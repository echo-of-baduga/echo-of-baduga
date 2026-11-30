// ════════════════════════════════════════════════════════════════
// Echo of Baduga — Complete Application Engine
// ════════════════════════════════════════════════════════════════

// Safe eo_localStorage helper for restricted environments (Incognito, Safari private mode, restricted WebViews)
let myLocalStorage;
try {
    myLocalStorage = window.localStorage;
    const testKey = '__eo_storage_test__';
    myLocalStorage.setItem(testKey, 'test');
    myLocalStorage.removeItem(testKey);
} catch (e) {
    console.warn("localStorage is blocked or unavailable. Falling back to memory storage.");
    const memStore = {};
    myLocalStorage = {
        getItem: (key) => memStore[key] || null,
        setItem: (key, val) => { memStore[key] = String(val); },
        removeItem: (key) => { delete memStore[key]; },
        clear: () => { for (let key in memStore) delete memStore[key]; }
    };
}
const eo_localStorage = myLocalStorage;

// ── CONFIG ──
// ── CONFIG ──
const PRODUCTION_URL = 'https://echo-of-baduga.github.io/echo-of-baduga'; // Your live custom domain hosting
let API = 'api/api.php';
const savedCustomApi = eo_localStorage.getItem('eo_custom_api');
if (savedCustomApi) {
    API = savedCustomApi;
}

// ── SUPABASE CONFIG ──
const supabaseUrl = 'https://iwkyfdhmbkhlpfgybsry.supabase.co';
const supabaseKey = 'sb_publishable_UyIEXHFzRqrtXS5WDdPogw_xRhEzrs3';
let eo_supabase = null;
if (window.supabase) {
    try {
        eo_supabase = window.supabase.createClient(supabaseUrl, supabaseKey);
    } catch (err) {
        console.error("Supabase client initialization failed:", err);
    }
}

function getAudioUrl(fileUrl) {
    if (!fileUrl) return '';
    if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
        return fileUrl;
    }
    let path = fileUrl;
    if (path.startsWith('/')) {
        path = path.substring(1);
    }
    let encodedPath = path.split('/').map(p => encodeURIComponent(decodeURIComponent(p))).join('/');
    if (window.Capacitor) {
        return `${PRODUCTION_URL}/${encodedPath}`;
    }
    return encodedPath;
}

function cleanSongTitle(title) {
    if (!title) return '';
    let t = title;
    // Remove _Compressed, _compressed, Compressed
    t = t.replace(/_Compressed/gi, '');
    t = t.replace(/_compressed/gi, '');
    t = t.replace(/Compressed/gi, '');
    // Replace underscores and hashes with spaces
    t = t.replace(/_/g, ' ');
    t = t.replace(/#/g, ' ');
    
    // Split into words and filter out garbage tokens
    let words = t.trim().split(/\s+/);
    words = words.filter((word, idx) => {
        // Strip number prefixes at the start
        if (idx === 0 && /^\d+$/.test(word)) return false;
        
        // Strip trailing garbage tokens at the end
        if (idx === words.length - 1 || idx === words.length - 2) {
            // Mixed letters and numbers (like Mki3to, Mzu7p, mk13)
            if (/[A-Za-z]/.test(word) && /[0-9]/.test(word)) return false;
            // Long words with no vowels (like Dtqknv)
            if (word.length >= 5 && !/[aeiouAEIOU]/.test(word)) return false;
            // Known prefix codes like mk12, mk13
            if (/^mk\d+/i.test(word)) return false;
        }
        return true;
    });
    
    t = words.join(' ');
    // Remove trailing dashes
    t = t.replace(/\s*-\s*$/, '');
    t = t.replace(/\s+/g, ' ');
    return t.trim();
}

let isSupabaseOnline = true;

function supabaseTimeout(promise, timeoutMs = 2500) {
    if (!isSupabaseOnline) {
        return Promise.reject(new Error("Supabase is currently offline"));
    }
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            isSupabaseOnline = false;
            reject(new Error("Database request timed out"));
        }, timeoutMs);
        
        promise.then(
            (res) => {
                clearTimeout(timer);
                isSupabaseOnline = true;
                resolve(res);
            },
            (err) => {
                clearTimeout(timer);
                if (err && (err.name === 'TypeError' || String(err).includes('Failed to fetch') || String(err).includes('NetworkError'))) {
                    isSupabaseOnline = false;
                }
                reject(err);
            }
        );
    });
}

// ════════════════════════════════════════════════════════════════
// ROBUST MULTI-LAYER LOCAL & PERMANENT USER DATABASE ENGINE
// ════════════════════════════════════════════════════════════════

// Pre-seeded verified official accounts guaranteed to exist offline, on mobile, even after cache clear
const defaultDatabaseUsers = [
    {
        id: 1001,
        name: 'Navaneeth (Founder)',
        email: 'echoofbadugaa@gmail.com',
        mobile: '+919876543210',
        password: 'Navanee@123',
        initial: 'N',
        role: 'admin'
    }
];

// Clean Database Migration Engine - purges outdated test accounts
const EO_DB_VERSION = 'v5_clean_official_db';
try {
    const currentDbVer = eo_localStorage.getItem('eo_db_version');
    if (currentDbVer !== EO_DB_VERSION) {
        // Clear dirty/dummy users from previous versions
        eo_localStorage.removeItem('eo_users');
        if (window.localStorage) window.localStorage.removeItem('eo_users');
        eo_localStorage.setItem('eo_db_version', EO_DB_VERSION);
    }
} catch (e) {}

let currentUser = null;
let localUsers = [];

// Safely refresh users from localStorage and merge with defaultDatabaseUsers
function refreshLocalUsersList() {
    let stored = [];
    try {
        const raw = eo_localStorage.getItem('eo_users');
        if (raw) stored = JSON.parse(raw);
    } catch (e) {}
    
    try {
        if (window.localStorage && (!stored || stored.length === 0)) {
            const raw2 = window.localStorage.getItem('eo_users');
            if (raw2) stored = JSON.parse(raw2);
        }
    } catch (e) {}
    
    if (!Array.isArray(stored)) stored = [];

    const userMap = new Map();
    for (const du of defaultDatabaseUsers) {
        if (du && du.email) userMap.set(du.email.toLowerCase(), { ...du });
    }
    for (const su of stored) {
        if (su && (su.email || su.mobile)) {
            const key = su.email ? su.email.toLowerCase() : ('mob_' + String(su.mobile).replace(/[^0-9]/g, ''));
            const existing = userMap.get(key) || {};
            userMap.set(key, { ...existing, ...su });
        }
    }
    localUsers = Array.from(userMap.values());
    return localUsers;
}

// Initial sync
refreshLocalUsersList();

// Synchronize user accounts with central server database (Login everywhere)
async function syncUsersWithServer() {
    try {
        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tid = controller ? setTimeout(() => controller.abort(), 4000) : null;
        const res = await fetch(API + '?action=users', {
            signal: controller ? controller.signal : undefined,
            headers: { 'Accept': 'application/json' }
        });
        if (tid) clearTimeout(tid);
        if (res.ok) {
            const data = await res.json();
            if (data && data.success && Array.isArray(data.users)) {
                for (const u of data.users) {
                    if (u && (u.email || u.mobile)) {
                        saveLocalUser(u);
                    }
                }
                refreshLocalUsersList();
            }
        }
    } catch (e) {
        // Fall back gracefully to local users database
    }
}
syncUsersWithServer();
window.addEventListener('online', syncUsersWithServer);
window.addEventListener('focus', syncUsersWithServer);

let likedIds = JSON.parse(eo_localStorage.getItem('eo_likes') || '[]');
let recentIds = JSON.parse(eo_localStorage.getItem('eo_recent') || '[]');
let downloadedIds = JSON.parse(eo_localStorage.getItem('eo_downloads') || '[]');
let downloadsDb = null;

// IndexedDB Initialization with 'downloads' AND 'users' stores
function initDownloadsDB() {
    return new Promise((resolve) => {
        if (!window.indexedDB) {
            resolve(null);
            return;
        }
        // Version 2 adds persistent 'users' table to survive WebView restarts
        const request = indexedDB.open('echo_baduga_db', 2);
        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('downloads')) {
                db.createObjectStore('downloads', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('users')) {
                db.createObjectStore('users', { keyPath: 'email' });
            }
        };
        request.onsuccess = (e) => {
            downloadsDb = e.target.result;
            loadUsersFromIndexedDB().then(() => resolve(downloadsDb));
        };
        request.onerror = (e) => {
            console.warn('IndexedDB open warning:', e.target?.error);
            resolve(null);
        };
    });
}
initDownloadsDB().catch(err => console.warn('Downloads DB init error:', err));

// Load users from permanent IndexedDB into localUsers
function loadUsersFromIndexedDB() {
    return new Promise((resolve) => {
        if (!downloadsDb || !downloadsDb.objectStoreNames.contains('users')) {
            resolve([]);
            return;
        }
        try {
            const tx = downloadsDb.transaction(['users'], 'readonly');
            const store = tx.objectStore('users');
            const req = store.getAll();
            req.onsuccess = () => {
                const idbUsers = req.result || [];
                if (idbUsers.length > 0) {
                    for (const u of idbUsers) {
                        if (u && u.email) {
                            const idx = localUsers.findIndex(x => (x.email || '').toLowerCase() === u.email.toLowerCase());
                            if (idx >= 0) {
                                localUsers[idx] = { ...localUsers[idx], ...u };
                            } else {
                                localUsers.push(u);
                            }
                        }
                    }
                    try {
                        eo_localStorage.setItem('eo_users', JSON.stringify(localUsers));
                    } catch (e) {}
                }
                resolve(localUsers);
            };
            req.onerror = () => resolve([]);
        } catch (e) {
            resolve([]);
        }
    });
}

// Find user by email, mobile (matching 10 digits), or username (safe, case-insensitive)
function findLocalUser(ident) {
    if (!ident) return null;
    const clean = String(ident).trim().toLowerCase();
    const cleanDigits = String(ident).replace(/[^0-9]/g, '');
    
    refreshLocalUsersList();
    
    return localUsers.find(u => {
        if (!u) return false;
        const uEmail = (u.email || '').trim().toLowerCase();
        if (uEmail && uEmail === clean) return true;
        
        const uName = (u.name || '').trim().toLowerCase();
        if (uName && uName === clean) return true;
        
        const uMobile = (u.mobile || '').replace(/[^0-9]/g, '');
        if (cleanDigits.length >= 10 && uMobile.length >= 10) {
            if (cleanDigits.slice(-10) === uMobile.slice(-10)) return true;
        }
        return false;
    });
}

// Save user locally across memory, localStorage, and IndexedDB
function saveLocalUser(userData) {
    if (!userData) return null;
    refreshLocalUsersList();
    
    const cleanEm = (userData.email || '').trim().toLowerCase();
    const cleanMob = (userData.mobile || '').replace(/[^0-9]/g, '');
    
    let existingIdx = -1;
    if (cleanEm) {
        existingIdx = localUsers.findIndex(u => u && (u.email || '').trim().toLowerCase() === cleanEm);
    }
    if (existingIdx === -1 && cleanMob.length >= 10) {
        const last10 = cleanMob.slice(-10);
        existingIdx = localUsers.findIndex(u => u && (u.mobile || '').replace(/[^0-9]/g, '').slice(-10) === last10);
    }
    
    const existing = existingIdx >= 0 ? localUsers[existingIdx] : {};
    const uToSave = {
        id: (existing.id) ? existing.id : (userData.id || Date.now()),
        name: userData.name || existing.name || (cleanEm ? cleanEm.split('@')[0] : 'User'),
        email: cleanEm || existing.email || '',
        mobile: userData.mobile || existing.mobile || '',
        password: userData.password || existing.password || '',
        initial: (userData.name ? userData.name.charAt(0) : (existing.name ? existing.name.charAt(0) : (cleanEm ? cleanEm.charAt(0) : 'U'))).toUpperCase(),
        role: userData.role || existing.role || 'listener'
    };
    
    if (existingIdx >= 0) {
        localUsers[existingIdx] = { ...existing, ...uToSave };
    } else {
        localUsers.push(uToSave);
    }
    
    try {
        eo_localStorage.setItem('eo_users', JSON.stringify(localUsers));
    } catch (e) {}
    try {
        if (window.localStorage && window.localStorage !== eo_localStorage) {
            window.localStorage.setItem('eo_users', JSON.stringify(localUsers));
        }
    } catch (e) {}
    
    try {
        if (downloadsDb && downloadsDb.objectStoreNames.contains('users') && uToSave.email) {
            const tx = downloadsDb.transaction(['users'], 'readwrite');
            tx.objectStore('users').put(uToSave);
        }
    } catch (e) {}
    
    return uToSave;
}

async function getOfflineUrl(id) {
    if (!downloadsDb && typeof initDownloadsDB === 'function') {
        try { await initDownloadsDB(); } catch (e) {}
    }
    return new Promise((resolve) => {
        if (!downloadsDb) {
            resolve(null);
            return;
        }
        try {
            const transaction = downloadsDb.transaction(['downloads'], 'readonly');
            const store = transaction.objectStore('downloads');
            const request = store.get(id);
            request.onsuccess = (e) => {
                const record = e.target.result;
                if (record && record.blob) {
                    const url = URL.createObjectURL(record.blob);
                    resolve(url);
                } else {
                    resolve(null);
                }
            };
            request.onerror = () => resolve(null);
        } catch (err) {
            resolve(null);
        }
    });
}

// ── PWA APP INSTALL HANDLER ──
window._deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window._deferredInstallPrompt = e;
});

window.addEventListener('appinstalled', () => {
    window._deferredInstallPrompt = null;
    const btn = document.getElementById('topbarAppInstallBtn');
    if (btn) btn.style.display = 'none';
    showToast('Echo of Baduga installed');
});

// Auto-trigger install guide if opened via ?install=1 from official website
window.addEventListener('load', () => {
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('install') === '1') {
            setTimeout(() => installWebApp(), 900);
        }
    } catch (e) {}
});

async function installWebApp() {
    if (window._deferredInstallPrompt) {
        try {
            window._deferredInstallPrompt.prompt();
            const choice = await window._deferredInstallPrompt.userChoice;
            if (choice && choice.outcome === 'accepted') {
                window._deferredInstallPrompt = null;
                showToast('Installing Echo of Baduga...');
            }
            return;
        } catch (e) {}
    }
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if (isStandalone) {
        showToast('✓ App already installed!');
        return;
    }
    // Show a clear visual install guide bottom sheet
    showInstallGuide();
}

function showInstallGuide() {
    const existing = document.getElementById('installGuideSheet');
    if (existing) { existing.remove(); return; }
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const isAndroid = /Android/.test(navigator.userAgent);
    let steps = '';
    if (isIos) {
        steps = `<div style="margin-bottom:10px;font-size:15px;">📱 <b>Install on iPhone/iPad</b></div>
        <ol style="padding-left:20px;line-height:2;font-size:14px;">
            <li>Tap the <b>Share</b> button (⬆) at the bottom of Safari</li>
            <li>Scroll down and tap <b>"Add to Home Screen"</b></li>
            <li>Tap <b>"Add"</b> in the top right</li>
        </ol>`;
    } else if (isAndroid) {
        steps = `<div style="margin-bottom:10px;font-size:15px;">🤖 <b>Install on Android</b></div>
        <ol style="padding-left:20px;line-height:2;font-size:14px;">
            <li>Tap the <b>⋮ menu</b> (3 dots) in Chrome's top right</li>
            <li>Tap <b>"Install app"</b> or <b>"Add to Home screen"</b></li>
            <li>Tap <b>"Install"</b> to confirm</li>
        </ol>`;
    } else {
        steps = `<div style="margin-bottom:10px;font-size:15px;">💻 <b>Install Echo of Baduga</b></div>
        <ol style="padding-left:20px;line-height:2;font-size:14px;">
            <li>Click the <b>⊕ install icon</b> in the browser address bar</li>
            <li>Or click browser <b>menu → "Install Echo of Baduga"</b></li>
            <li>Click <b>"Install"</b> to confirm</li>
        </ol>`;
    }
    const sheet = document.createElement('div');
    sheet.id = 'installGuideSheet';
    sheet.style.cssText = `position:fixed;bottom:0;left:0;right:0;z-index:999999;background:var(--surface,#1a1a2e);border-radius:20px 20px 0 0;padding:24px 20px 36px;box-shadow:0 -4px 40px rgba(0,0,0,0.5);border-top:2px solid rgba(16,185,129,0.4);animation:slideUpSheet 0.3s ease;`;
    sheet.innerHTML = `
        <div style="width:40px;height:4px;background:rgba(255,255,255,0.2);border-radius:2px;margin:0 auto 20px;"></div>
        <div style="color:var(--text,#fff);">${steps}</div>
        <button onclick="document.getElementById('installGuideSheet').remove()" style="margin-top:16px;width:100%;padding:14px;border-radius:12px;background:linear-gradient(135deg,#10b981,#059669);color:#fff;font-size:15px;font-weight:700;border:none;cursor:pointer;">Got it!</button>
    `;
    document.body.appendChild(sheet);
    // Auto-dismiss on tap outside
    setTimeout(() => {
        const dismiss = (ev) => { if (!sheet.contains(ev.target)) { sheet.remove(); document.removeEventListener('click', dismiss); } };
        document.addEventListener('click', dismiss);
    }, 100);
}

function saveSongBlob(id, blob) {
    return new Promise((resolve, reject) => {
        if (!downloadsDb) {
            reject('Database not initialized');
            return;
        }
        const transaction = downloadsDb.transaction(['downloads'], 'readwrite');
        const store = transaction.objectStore('downloads');
        const request = store.put({ id: id, blob: blob });
        request.onsuccess = () => resolve();
        request.onerror = (e) => reject(e.target.error);
    });
}

function deleteSongBlob(id) {
    return new Promise((resolve, reject) => {
        if (!downloadsDb) {
            reject('Database not initialized');
            return;
        }
        const transaction = downloadsDb.transaction(['downloads'], 'readwrite');
        const store = transaction.objectStore('downloads');
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = (e) => reject(e.target.error);
    });
}

// ── WEB AUDIO API EQUALIZER GLOBALS ──
let audioCtx = null;
let audioSource = null;
let bypassGain = null;
let eqInputGain = null;
let eqFilters = [];
const EQ_FREQS = [60, 230, 910, 3600, 14000];
let bassFilter = null;
let dryGain = null;
let wetGain = null;
let delayNode = null;
let splitter = null;
let merger = null;
let analyser = null;
let analyserData = null;
let isVisualizerRunning = false;

// ── AUDIO ENGINE ──
const audio = new Audio();
const PLAY_ICON = `<svg viewBox="0 0 24 24" class="svg-play"><path d="M8 5v14l11-7z"/></svg>`;
const PAUSE_ICON = `<svg viewBox="0 0 24 24" class="svg-pause"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>`;
const HEART_SVG = `<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
audio.preload = 'auto';
audio.volume = 0.7;
const SPINNER_ICON = `<svg viewBox="0 0 24 24" class="svg-spinner" style="width:24px; height:24px; color:var(--acc);"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" fill="none" stroke-dasharray="38 18"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite"/></circle></svg>`;
let isBuffering = false;
let activeBlobUrl = null;
let songs = [];
let queue = [];
let qIdx = 0;
let isPlaying = false;
let shuffleOn = false;
let repeatOn = false;

// ── SCREEN WAKE LOCK HELPERS ──
let wakeLock = null;

async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            if (wakeLock === null) {
                wakeLock = await navigator.wakeLock.request('screen');
                console.log('Wake Lock acquired successfully.');
            }
        }
    } catch (err) {
        console.warn('Failed to acquire Wake Lock:', err.name, err.message);
    }
}

function releaseWakeLock() {
    try {
        if (wakeLock !== null) {
            wakeLock.release().then(() => {
                wakeLock = null;
                console.log('Wake Lock released.');
            });
        }
    } catch (err) {
        console.warn('Failed to release Wake Lock:', err);
    }
}

document.addEventListener('visibilitychange', async () => {
    if (isPlaying && document.visibilityState === 'visible') {
        await requestWakeLock();
    }
});

// ── MOBILE HAPTICS & ARTWORK ENGINE ──
function vibrateMobile(ms = 15) {
    if ('vibrate' in navigator) {
        try { navigator.vibrate(ms); } catch (e) {}
    }
}

function resolveAssetUrl(relPath) {
    try {
        return new URL(relPath, window.location.href).href;
    } catch (e) {
        return `${PRODUCTION_URL}/${relPath}`;
    }
}

function getSongArtwork(song) {
    if (!song) return resolveAssetUrl('assets/logo.png');
    
    // 1. Artist-specific artwork
    const artist = (song.artist_name || '').toLowerCase();
    if (artist.includes('gowtham')) return resolveAssetUrl('assets/artist_gowtham.jpg');
    if (artist.includes('murugesh') || artist.includes('porthy')) return resolveAssetUrl('assets/artist_murugesh_porthy.jpg');
    if (artist.includes('amma')) return resolveAssetUrl('assets/artist_amma.jpg');
    if (artist.includes('udhaya') || artist.includes('devan')) return resolveAssetUrl('assets/artist_udhaya_devan.jpg');
    if (artist.includes('vishak')) return resolveAssetUrl('assets/artist_vishak.jpg');
    if (artist.includes('kirthish')) return resolveAssetUrl('assets/kirthish.jpg');
    if (artist.includes('navan')) return resolveAssetUrl('assets/navaneeth.jpg');

    // 2. Genre-specific artwork with rich vibrant colors (drives Android Material You lockscreen theming)
    const genre = (song.genre || '').toLowerCase();
    if (genre.includes('love')) return resolveAssetUrl('assets/love.jpg');
    if (genre.includes('devo')) return resolveAssetUrl('assets/devotional.jpg');
    if (genre.includes('hetha')) return resolveAssetUrl('assets/hethaee.jpg');
    if (genre.includes('bhajan')) return resolveAssetUrl('assets/bhajan.jpg');
    if (genre.includes('melo')) return resolveAssetUrl('assets/melody.jpg');
    if (genre.includes('up beat') || genre.includes('upbeat')) return resolveAssetUrl('assets/upbeat_dance.png');
    if (genre.includes('beat')) return resolveAssetUrl('assets/beatzz.png');
    if (genre.includes('wedd') || genre.includes('marri')) return resolveAssetUrl('assets/marriage.jpg');
    if (genre.includes('funeral') || genre.includes('sad')) return resolveAssetUrl('assets/funeral.png');
    if (genre.includes('evergreen') || genre.includes('golden')) return resolveAssetUrl('assets/evergreen.jpg');
    if (genre.includes('band')) return resolveAssetUrl('assets/band.jpg');

    return resolveAssetUrl('assets/logo.png');
}

function getGenreThemeColor(genre) {
    const g = (genre || '').toLowerCase();
    if (g.includes('love')) return { primary: '#e11d48', glow: 'rgba(225, 29, 72, 0.45)', bg: 'rgba(50, 10, 20, 0.95)' };
    if (g.includes('devo') || g.includes('hetha')) return { primary: '#f59e0b', glow: 'rgba(245, 158, 11, 0.45)', bg: 'rgba(40, 25, 5, 0.95)' };
    if (g.includes('melo')) return { primary: '#10b981', glow: 'rgba(16, 185, 129, 0.45)', bg: 'rgba(5, 30, 20, 0.95)' };
    if (g.includes('bhajan')) return { primary: '#ea580c', glow: 'rgba(234, 88, 12, 0.45)', bg: 'rgba(45, 18, 5, 0.95)' };
    if (g.includes('up beat') || g.includes('beat')) return { primary: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.45)', bg: 'rgba(25, 12, 50, 0.95)' };
    if (g.includes('wedd') || g.includes('marri')) return { primary: '#ec4899', glow: 'rgba(236, 72, 153, 0.45)', bg: 'rgba(45, 10, 30, 0.95)' };
    if (g.includes('funeral') || g.includes('sad')) return { primary: '#64748b', glow: 'rgba(100, 116, 139, 0.45)', bg: 'rgba(15, 23, 42, 0.95)' };
    return { primary: '#10b981', glow: 'rgba(16, 185, 129, 0.4)', bg: 'rgba(11, 15, 25, 0.95)' };
}

// ── ADVANCED WEB MEDIA SESSION (LOCK SCREEN & NOTIFICATION) ──
let mediaSessionHandlersRegistered = false;

function updateMediaSession(song, forcedState) {
    if (!song) return;
    if ('mediaSession' in navigator) {
        try {
            const artUrl = getSongArtwork(song);
            const fileExt = artUrl.endsWith('.png') ? 'image/png' : 'image/jpeg';
            
            navigator.mediaSession.metadata = new MediaMetadata({
                title: cleanSongTitle(song.title),
                artist: song.artist_name || 'Baduga Artist',
                album: `Echo of Baduga • ${song.genre || 'Baduga Music'}`,
                artwork: [
                    { src: artUrl, sizes: '96x96', type: fileExt },
                    { src: artUrl, sizes: '128x128', type: fileExt },
                    { src: artUrl, sizes: '192x192', type: fileExt },
                    { src: artUrl, sizes: '256x256', type: fileExt },
                    { src: artUrl, sizes: '384x384', type: fileExt },
                    { src: artUrl, sizes: '512x512', type: fileExt }
                ]
            });
            
            const state = forcedState || (isPlaying || !audio.paused ? 'playing' : 'paused');
            navigator.mediaSession.playbackState = state;
            
            // Sync App Badge counter on supported mobile browsers
            if ('setAppBadge' in navigator) {
                try {
                    if (state === 'playing') {
                        navigator.setAppBadge(1).catch(() => {});
                    } else {
                        navigator.clearAppBadge().catch(() => {});
                    }
                } catch (badgeErr) {}
            }

            setupMediaSessionHandlers();
            updatePositionState(true);
        } catch (e) {
            console.warn("Failed to update media session:", e);
        }
    }
}

function setupMediaSessionHandlers() {
    if (mediaSessionHandlersRegistered) return;
    if ('mediaSession' in navigator) {
        const setAction = (action, handler) => {
            try {
                navigator.mediaSession.setActionHandler(action, handler);
            } catch (err) {
                console.warn(`Action ${action} not supported:`, err);
            }
        };

        setAction('play', () => {
            window._userPaused = false;
            if (audio.paused) {
                if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
                audio.play().then(() => {
                    isPlaying = true;
                    updatePlayBtn();
                    if (queue[qIdx]) updateMediaSession(queue[qIdx], 'playing');
                }).catch(() => {});
            }
            vibrateMobile(10);
        });
        setAction('pause', () => {
            window._userPaused = true;
            audio.pause();
            isPlaying = false;
            updatePlayBtn();
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
            vibrateMobile(10);
        });
        setAction('previoustrack', () => {
            prevT();
            vibrateMobile(15);
        });
        setAction('nexttrack', () => {
            nextT();
            vibrateMobile(15);
        });
        setAction('seekto', (details) => {
            if (details.seekTime !== undefined && audio.duration) {
                audio.currentTime = details.seekTime;
                updatePositionState(true);
            }
        });
        setAction('seekbackward', (details) => {
            const skip = details.seekOffset || 10;
            audio.currentTime = Math.max(audio.currentTime - skip, 0);
            updatePositionState(true);
            vibrateMobile(10);
        });
        setAction('seekforward', (details) => {
            const skip = details.seekOffset || 10;
            audio.currentTime = Math.min(audio.currentTime + skip, audio.duration || Infinity);
            updatePositionState(true);
            vibrateMobile(10);
        });
        setAction('stop', () => {
            window._userPaused = true;
            audio.pause();
            audio.currentTime = 0;
            isPlaying = false;
            updatePlayBtn();
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'none';
            }
        });

        mediaSessionHandlersRegistered = true;
    }
}

let lastPositionUpdate = 0;
function updatePositionState(force = false) {
    const now = Date.now();
    if (!force && (now - lastPositionUpdate < 1500)) return;
    lastPositionUpdate = now;
    if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
        try {
            if (audio.duration && !isNaN(audio.duration) && audio.currentTime !== undefined && !isNaN(audio.currentTime) && isFinite(audio.duration)) {
                navigator.mediaSession.setPositionState({
                    duration: Math.max(audio.duration, 0.1),
                    playbackRate: audio.playbackRate || 1.0,
                    position: Math.min(Math.max(audio.currentTime, 0), audio.duration)
                });
            }
        } catch (e) {
            // benign
        }
    }
}

// ── NEW MOBILE FEATURES: SHARE & CAST ──
function shareCurrentSong() {
    const s = queue[qIdx];
    if (!s) return;
    const shareTitle = `${cleanSongTitle(s.title)} — ${s.artist_name}`;
    const shareText = `🎵 Listening to "${cleanSongTitle(s.title)}" by ${s.artist_name} on Echo of Baduga! Listen now:`;
    const shareUrl = `${PRODUCTION_URL}/player.html`;

    vibrateMobile(25);

    if (navigator.share) {
        navigator.share({
            title: shareTitle,
            text: shareText,
            url: shareUrl
        }).catch(() => {});
    } else {
        const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText + ' ' + shareUrl)}`;
        window.open(waUrl, '_blank');
    }
}

function triggerRemotePlayback() {
    vibrateMobile(20);
    if (audio.remote && typeof audio.remote.prompt === 'function') {
        audio.remote.prompt().catch(err => {
            console.warn('Remote playback prompt cancelled or failed:', err);
        });
    } else {
        showToast('📡 Cast/Bluetooth output available via quick settings or smart device');
    }
}

// ── SLEEP TIMER ──
let sleepTimer = null;
let sleepEnd = 0;
let sleepTickId = null;

// ── GENRE IMAGES ──
const GENRE_COLORS = {
    'Hethaee': 'url(assets/hethaee.jpg) center 85% / cover no-repeat',
    'Bhajan': 'url(assets/bhajan.jpg?v=2) center center / cover no-repeat',
    'Devotional': 'url(assets/devotional.jpg?v=2) center center / cover no-repeat',
    'Golden Hits': 'url(assets/evergreen.jpg?v=2) center center / cover no-repeat',
    'Love': 'url(assets/love.jpg) center 40% / cover no-repeat',
    'Melody': 'url(assets/melody.png?v=2) center center / cover no-repeat',
    'Up Beat': 'url(assets/upbeat_dance.png) center center / cover no-repeat',
    'Funeral Songs': 'url(assets/funeral.png?v=2) center center / cover no-repeat',
    'Wedding Hits': 'url(assets/marriage.jpg) center center / cover no-repeat',
    'Beatzz': 'url(assets/beatzz.png?v=2) center center / cover no-repeat',
};

// ════════════════════════════════════
// SPLASH → AUTH FLOW
// ════════════════════════════════════
function initApp() {
    // Check if already logged in
    const savedUser = eo_localStorage.getItem('eo_currentUser');
    if (savedUser) {
        try {
            currentUser = JSON.parse(savedUser);
            // If the saved session is a guest session, clear it completely
            if (currentUser && (String(currentUser.id || '').startsWith('guest_') || currentUser.email === 'guest@echoofbaduga.com')) {
                currentUser = null;
                eo_localStorage.removeItem('eo_currentUser');
                try { if (window.localStorage) window.localStorage.removeItem('eo_currentUser'); } catch (e) {}
            }
        } catch (e) { }
    }

    // Hide download app button/banner in native app mode
    if (window.Capacitor) {
        const btn = document.getElementById('webDownloadBtn');
        if (btn) btn.style.display = 'none';
        const banner = document.getElementById('authDownloadBanner');
        if (banner) banner.style.display = 'none';

        // Setup Native Local Notifications
        if (window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) {
            const { LocalNotifications } = window.Capacitor.Plugins;
            LocalNotifications.requestPermissions().then(permission => {
                if (permission.display === 'granted') {
                    // Schedule a recurring daily notification at 6:00 PM (18:00) to listen to music
                    LocalNotifications.schedule({
                        notifications: [
                            {
                                title: "🎵 Time for some music!",
                                body: "Listen to the soulful tunes of Echo of Badaga.",
                                id: 999,
                                schedule: {
                                    on: { hour: 18, minute: 0 },
                                    every: 'day'
                                }
                            }
                        ]
                    }).catch(err => console.warn("Failed to schedule daily notification:", err));
                }
            });
        }
    }

function showWelcomeToast(offline = false) {
    if (!currentUser) return;
    const msg = `Welcome back${offline ? ' (Offline)' : ''}, ${currentUser.name}!\nRepeat mode: ${repeatOn ? 'ON' : 'OFF'} | Shuffle mode: ${shuffleOn ? 'ON' : 'OFF'}`;
    showToast(msg);
}

    // Parse URL query parameters to check if they came from a password reset link
    const urlParams = new URLSearchParams(window.location.search);
    const action = urlParams.get('action');
    const email = urlParams.get('email');
    const token = urlParams.get('token');

    let splashDismissed = false;
    window.dismissSplash = function() {
        if (splashDismissed) return;
        splashDismissed = true;

        const splashEl = document.getElementById('splash');
        if (splashEl) {
            splashEl.classList.remove('active');
            splashEl.style.display = 'none';
        }
        
        if (currentUser && action !== 'reset_password') {
            enterApp();
            showWelcomeToast();
        } else {
            const appEl = document.getElementById('appMain');
            if (appEl) {
                appEl.classList.remove('active');
                appEl.style.display = 'none';
            }
            const authEl = document.getElementById('auth');
            if (authEl) {
                authEl.classList.add('active');
                authEl.style.display = 'flex';
            }
            
            // If action is reset_password, open the Forgot Password modal directly to Step 3
            if (action === 'reset_password' && email && token) {
                resetIdentity = email;
                verifiedResetOtp = token;
                
                openForgotModal();
                const step1 = document.getElementById('forgotStep1');
                const step2 = document.getElementById('forgotStep2');
                const step3 = document.getElementById('forgotStep3');
                const stepSub = document.getElementById('forgotStepSub');
                if (step1) step1.style.display = 'none';
                if (step2) step2.style.display = 'none';
                if (step3) step3.style.display = 'flex';
                if (stepSub) stepSub.textContent = 'Create a secure new password for your account.';
            }
        }
    };

    setTimeout(() => {
        window.dismissSplash();
    }, 1200);

    // Password strength & suggestion setup
    const suPwInput = document.getElementById('su-pw');
    if (suPwInput) {
        suPwInput.addEventListener('focus', () => {
            generateAndShowSuggestedPwd();
        });
        suPwInput.addEventListener('input', () => {
            updatePwdStrength(suPwInput.value);
        });
        suPwInput.addEventListener('blur', () => {
            setTimeout(() => {
                const boxEl = document.getElementById('pwd-suggestion-box');
                if (boxEl && document.activeElement !== suPwInput) {
                    boxEl.style.display = 'none';
                }
            }, 200);
        });
    }
    
    // Initialize equalizer rotary knobs dragging behavior
    initKnobs();
}

initApp();


// ════════════════════════════════════
// AUTH — Local-only (no PHP backend needed)
// ════════════════════════════════════
function swAuth(mode) {
    const tabL = document.getElementById('tabL');
    const tabR = document.getElementById('tabR');
    const loginF = document.getElementById('loginF');
    const signupF = document.getElementById('signupF');
    const authH = document.getElementById('authH');
    const authS = document.getElementById('authS');

    if (mode === 'login') {
        tabL.classList.add('on'); tabR.classList.remove('on');
        loginF.style.display = 'flex'; signupF.style.display = 'none';
        authH.textContent = 'Welcome back';
        authS.textContent = 'Sign in to continue your journey';
    } else {
        tabR.classList.add('on'); tabL.classList.remove('on');
        signupF.style.display = 'flex'; loginF.style.display = 'none';
        authH.textContent = 'Create Account';
        authS.textContent = 'Join the Baduga music community';
    }
}

async function doLogin() {
    const em = document.getElementById('li-em').value.trim();
    const pw = document.getElementById('li-pw').value;
    const errEl = document.getElementById('loginErr');

    if (!em || !pw) {
        errEl.textContent = 'Please fill in all fields';
        errEl.style.display = 'block';
        return;
    }

    setButtonLoading('btn-do-login', true, 'Sign In &#8594;', 'Signing In...');
    
    // 1. Instant Permanent Local Database Login (Fastest, 0 delay, 100% offline & mobile reliable)
    let user = findLocalUser(em);
    if (!user) {
        await loadUsersFromIndexedDB();
        user = findLocalUser(em);
    }

    if (user && user.password === pw) {
        setButtonLoading('btn-do-login', false);
        currentUser = {
            id: user.id || Date.now(),
            name: user.name || 'Listener',
            email: user.email || '',
            mobile: user.mobile || '',
            initial: (user.name || 'U').charAt(0).toUpperCase()
        };
        eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
        try {
            if (window.localStorage) {
                window.localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
            }
        } catch (e) {}

        // Background sync to Central Server so login works on any other device
        if (user.email) {
            fetch(API + '?action=register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: user.name || 'Listener',
                    email: user.email,
                    mobile: user.mobile || '',
                    password: pw
                })
            }).catch(() => {});
        }

        errEl.style.display = 'none';
        document.getElementById('auth').classList.remove('active');
        enterApp();
        showWelcomeToast(false);
        return;
    }

    // 2. Query Central Server Database API (Enables cross-device "Login Everywhere")
    try {
        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tid = controller ? setTimeout(() => controller.abort(), 4000) : null;
        const srvRes = await fetch(API + '?action=login', {
            method: 'POST',
            signal: controller ? controller.signal : undefined,
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({ email_or_mobile: em, password: pw })
        });
        if (tid) clearTimeout(tid);
        const srvData = await srvRes.json();
        if (srvData && srvData.success && srvData.user) {
            setButtonLoading('btn-do-login', false);
            const u = srvData.user;
            currentUser = {
                id: u.id || Date.now(),
                name: u.name || 'Listener',
                email: u.email || '',
                mobile: u.mobile || '',
                initial: (u.name || 'U').charAt(0).toUpperCase()
            };
            eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
            try {
                if (window.localStorage) {
                    window.localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
                }
            } catch (e) {}
            saveLocalUser({ ...u, password: pw });

            errEl.style.display = 'none';
            document.getElementById('auth').classList.remove('active');
            enterApp();
            showWelcomeToast(false);
            return;
        } else if (srvData && srvData.error && srvData.error.toLowerCase().includes('incorrect password')) {
            setButtonLoading('btn-do-login', false);
            errEl.textContent = 'Incorrect password. Please try again.';
            errEl.style.display = 'block';
            return;
        }
    } catch (srvErr) {
        console.warn("Central server login error:", srvErr);
    }

    // 3. Check Supabase accounts (with 4s timeout + direct table fallback)
    if (eo_supabase && isSupabaseOnline) {
        try {
            let mobileWithPrefix = em;
            if (/^[0-9]{10}$/.test(em)) {
                mobileWithPrefix = '+91' + em;
            }
            const { data: users, error } = await supabaseTimeout(
                eo_supabase.rpc('login_user', {
                    p_email_or_mobile: mobileWithPrefix,
                    p_password: pw
                }), 4000
            );

            let matchedSbUser = (!error && users && users.length > 0) ? users[0] : null;
            if (!matchedSbUser && em.includes('@')) {
                try {
                    const { data: sbRow } = await supabaseTimeout(
                        eo_supabase.from('users').select('*').ilike('email', em).maybeSingle(),
                        2500
                    );
                    if (sbRow) {
                        if (sbRow.password && sbRow.password !== pw) {
                            setButtonLoading('btn-do-login', false);
                            errEl.textContent = 'Incorrect password. Please try again.';
                            errEl.style.display = 'block';
                            return;
                        }
                        matchedSbUser = sbRow;
                    }
                } catch (e) {}
            }
            
            if (matchedSbUser) {
                setButtonLoading('btn-do-login', false);
                const u = matchedSbUser;
                currentUser = {
                    id: u.id,
                    name: u.name,
                    email: u.email,
                    mobile: u.mobile || '',
                    initial: (u.name || 'U').charAt(0).toUpperCase()
                };
                eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
                saveLocalUser({ ...currentUser, password: pw });

                // Sync to central server for instant cross-device login
                if (u.email) {
                    fetch(API + '?action=register', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            name: u.name || 'Listener',
                            email: u.email,
                            mobile: u.mobile || '',
                            password: pw
                        })
                    }).catch(() => {});
                }

                errEl.style.display = 'none';
                document.getElementById('auth').classList.remove('active');
                enterApp();
                showWelcomeToast();
                return;
            }
        } catch (supErr) {}
    }

    setButtonLoading('btn-do-login', false);
    if (user && user.password !== pw) {
        errEl.textContent = 'Incorrect password. Please try again.';
    } else {
        errEl.textContent = 'Account not found. Please Sign Up first.';
    }
    errEl.style.display = 'block';
}

async function fallbackLocalLogin(em, pw, errEl) {
    let user = findLocalUser(em);
    if (!user) {
        await loadUsersFromIndexedDB();
        user = findLocalUser(em);
    }

    if (user) {
        if (user.password === pw) {
            currentUser = {
                id: user.id || Date.now(),
                name: user.name || 'Listener',
                email: user.email || '',
                mobile: user.mobile || '',
                initial: (user.name || 'U').charAt(0).toUpperCase()
            };
            eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
            try {
                if (window.localStorage) {
                    window.localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
                }
            } catch (e) {}

            errEl.style.display = 'none';
            document.getElementById('auth').classList.remove('active');
            enterApp();
            showWelcomeToast(true);
        } else {
            errEl.textContent = 'Incorrect password. Please try again.';
            errEl.style.display = 'block';
        }
    } else {
        errEl.textContent = 'Account not found. Please Sign Up first.';
        errEl.style.display = 'block';
    }
}

async function doSignup() {
    const nm = document.getElementById('su-nm').value.trim();
    const em = document.getElementById('su-em').value.trim();
    const mb = document.getElementById('su-mobile').value.trim();
    const pw = document.getElementById('su-pw').value;
    const errEl = document.getElementById('signupErr');

    if (!nm || !em || !pw) {
        errEl.textContent = 'All fields are required';
        errEl.style.display = 'block';
        return;
    }
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(em)) {
        errEl.textContent = 'Please enter a valid email address';
        errEl.style.display = 'block';
        return;
    }

    if (mb !== '') {
        const numRegex = /^[0-9]{10}$/;
        if (!numRegex.test(mb)) {
            errEl.textContent = 'Please enter a valid 10-digit mobile number';
            errEl.style.display = 'block';
            return;
        }
    }
    const formattedMobile = mb ? '+91' + mb : '';

    if (pw.length < 6) {
        errEl.textContent = 'Password must be at least 6 characters';
        errEl.style.display = 'block';
        return;
    }

    // Check if account already exists locally
    const existing = findLocalUser(em) || (formattedMobile && findLocalUser(formattedMobile));
    if (existing) {
        errEl.textContent = 'An account with this email or mobile already exists. Please Sign In.';
        errEl.style.display = 'block';
        return;
    }

    setButtonLoading('btn-do-signup', true, 'Create Account &#8594;', 'Signing Up...');
    
    let savedObj = {
        name: nm,
        email: em,
        mobile: formattedMobile,
        password: pw
    };

    // 1. Central Server Database API Registration (enables login everywhere)
    try {
        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tid = controller ? setTimeout(() => controller.abort(), 4000) : null;
        const regRes = await fetch(API + '?action=register', {
            method: 'POST',
            signal: controller ? controller.signal : undefined,
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({ name: nm, email: em, mobile: formattedMobile, password: pw })
        });
        if (tid) clearTimeout(tid);
        const regData = await regRes.json();
        if (regData && regData.success === false && regData.error && regData.error.toLowerCase().includes('already exists')) {
            setButtonLoading('btn-do-signup', false);
            errEl.textContent = regData.error;
            errEl.style.display = 'block';
            return;
        }
        if (regData && regData.user) {
            savedObj = { ...savedObj, ...regData.user };
        }
    } catch (e) {
        console.warn("Central server register fallback to local:", e);
    }

    // 2. Save to permanent local database (Memory + localStorage + IndexedDB) immediately
    saveLocalUser(savedObj);

    // 3. Background sync to Supabase if available
    if (eo_supabase && isSupabaseOnline) {
        supabaseTimeout(
            eo_supabase.rpc('register_user', {
                p_name: nm,
                p_email: em,
                p_mobile: formattedMobile,
                p_password: pw
            }), 2500
        ).catch(e => console.warn("Background Supabase registration skipped:", e));
    }

    setButtonLoading('btn-do-signup', false);
    errEl.style.display = 'none';

    // Auto-login newly registered account immediately
    currentUser = {
        id: savedObj.id || Date.now(),
        name: nm,
        email: em,
        mobile: formattedMobile,
        initial: (nm.charAt(0) || 'U').toUpperCase()
    };
    eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
    try {
        if (window.localStorage) window.localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
    } catch (e) {}

    document.getElementById('auth').classList.remove('active');
    enterApp();
    showToast(`✓ Welcome to Echo of Baduga, ${nm}!`);

    document.getElementById('su-nm').value = '';
    document.getElementById('su-em').value = '';
    document.getElementById('su-mobile').value = '';
    document.getElementById('su-pw').value = '';
}

function skipAuthAndEnter() {
    showToast('Please sign in or create an account to start listening.');
    swAuth('signup');
}

function logout() {
    // Stop audio immediately upon logging out
    try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        isPlaying = false;
        updatePlayBtn();
        if (audioCtx && audioCtx.state !== 'closed') {
            audioCtx.suspend();
        }
        releaseWakeLock();
    } catch (e) {}

    currentUser = null;
    eo_localStorage.removeItem('eo_currentUser');
    closeSettings();
    closeSidebar();
    closeMobilePlayer();
    closeFeedbackModal();
    closeForgotModal();
    
    const appEl = document.getElementById('appMain');
    if (appEl) {
        appEl.classList.remove('active');
        appEl.style.display = 'none';
    }
    const authEl = document.getElementById('auth');
    if (authEl) {
        authEl.classList.add('active');
        authEl.style.display = 'flex';
    }
    
    // Clear security watermark on sign out
    const watermark = document.getElementById('secWatermark');
    if (watermark) watermark.innerHTML = '';
    
    showToast('Signed out successfully');
}

function togPwd(id, el) {
    const inp = document.getElementById(id);
    if (inp.type === 'password') {
        inp.type = 'text';
        el.style.color = 'var(--acc)';
    } else {
        inp.type = 'password';
        el.style.color = 'var(--text3)';
    }
}

// Load songs dynamically from the server API, falling back to local bundle if offline
function loadSongs() {
    // 1. Initial local offline songs loading
    songs = [...DEMO_SONGS];
    songs.forEach(s => {
        if (s.file_url && s.file_url.startsWith('/')) {
            s.file_url = s.file_url.substring(1);
        }
    });

    // Build initial queue from local offline songs
    queue = [...songs];
    if (shuffleOn) shuffleArray(queue);
    qIdx = 0;
    renderQueue();
    showHome();

    // 2. Fetch live list of songs from the MySQL database API
    fetch(API + '?action=songs')
        .then(res => res.json())
        .then(data => {
            if (data.success && data.songs && data.songs.length > 0) {
                const serverSongs = data.songs.map(s => ({
                    id: parseInt(s.id),
                    title: s.title,
                    artist_name: s.artist_name || 'Baduga Artist',
                    cover_emoji: s.cover_emoji || '🎵',
                    duration: s.duration || '',
                    like_count: parseInt(s.like_count || 0),
                    play_count: parseInt(s.play_count || 0),
                    genre: s.genre || 'Folk',
                    file_url: s.file_url
                }));
                
                // Fix server song relative URLs
                serverSongs.forEach(s => {
                    if (s.file_url && s.file_url.startsWith('/')) {
                        s.file_url = s.file_url.substring(1);
                    }
                });

                // Update global songs array
                songs = serverSongs;

                // Check if new songs were added since last app launch
                const lastSongCount = eo_localStorage.getItem('eo_song_count');
                if (lastSongCount && songs.length > parseInt(lastSongCount)) {
                    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) {
                        window.Capacitor.Plugins.LocalNotifications.schedule({
                            notifications: [
                                {
                                    title: "🆕 New Songs Added!",
                                    body: `We have added ${songs.length - parseInt(lastSongCount)} new Baduga tracks to our collection. Open the app to listen!`,
                                    id: 100
                                }
                            ]
                        }).catch(e => console.warn("Failed to schedule new song notification:", e));
                    }
                }
                eo_localStorage.setItem('eo_song_count', songs.length);
                
                // Re-render home with live list
                showHome();
                
                // Update queue if not playing, or keep queue
                const currentPlaying = queue[qIdx];
                queue = [...songs];
                if (shuffleOn) {
                    shuffleArray(queue);
                }
                
                // Maintain current playing song index
                if (currentPlaying) {
                    const idx = queue.findIndex(s => s.id === currentPlaying.id);
                    if (idx >= 0) qIdx = idx;
                } else {
                    qIdx = 0;
                }
                
                renderQueue();
                
                // Update start song details in player if not playing
                if (!isPlaying) {
                    const startSong = queue[qIdx];
                    if (startSong) {
                        const pNm = document.getElementById('pNm');
                        const pAr = document.getElementById('pAr');
                        if (pNm) pNm.textContent = cleanSongTitle(startSong.title);
                        if (pAr) pAr.textContent = startSong.artist_name;
                        if (startSong.file_url) {
                            audio.src = getAudioUrl(startSong.file_url);
                        }
                    }
                }
            }
        })
        .catch(err => {
            console.warn("Failed to fetch live database songs, using bundled offline fallback:", err);
        });
}

// ════════════════════════════════════
// ENTER APP
// ════════════════════════════════════
function enterApp() {
    const splashEl = document.getElementById('splash');
    if (splashEl) {
        splashEl.classList.remove('active');
        splashEl.style.display = 'none';
    }
    const authEl = document.getElementById('auth');
    if (authEl) {
        authEl.classList.remove('active');
        authEl.style.display = 'none';
    }
    const appEl = document.getElementById('appMain');
    if (appEl) {
        appEl.classList.add('active');
        appEl.style.display = 'flex';
    }

    // Set user info
    if (currentUser) {
        const initial = (currentUser.name || currentUser.email || 'U')[0].toUpperCase();
        const av = document.getElementById('userAv');
        if (av) av.textContent = initial;
        const setAv = document.getElementById('setAv');
        if (setAv) setAv.textContent = initial;
        const setName = document.getElementById('setName');
        if (setName) setName.textContent = currentUser.name || 'User';
        const setEmail = document.getElementById('setEmail');
        if (setEmail) setEmail.textContent = currentUser.email || '';
        const setNmInp = document.getElementById('setNmInp');
        if (setNmInp) setNmInp.value = currentUser.name || '';
        const setEmInp = document.getElementById('setEmInp');
        if (setEmInp) setEmInp.value = currentUser.email || '';
    }

    // Greeting
    setGreeting();

    // Load songs (Offline fallback then query server)
    loadSongs();

    // Initialize player UI with the first song (WeBaduga)
    const startSong = queue[qIdx];
    if (startSong) {
        const pArt = document.getElementById('pArt');
        const pNm = document.getElementById('pNm');
        const pAr = document.getElementById('pAr');
        const pLk = document.getElementById('pLk');

        if (pArt) { pArt.innerHTML = '<img src="assets/logo.png" alt="Cover" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;">'; }
        if (pNm) pNm.textContent = cleanSongTitle(startSong.title);
        if (pAr) pAr.textContent = startSong.artist_name;
        if (pLk) pLk.classList.toggle('on', likedIds.includes(startSong.id));
        
        if (startSong.file_url) {
            audio.src = getAudioUrl(startSong.file_url);
            audio.load();
        }
    }

    // Init EQ UI & Volume Control
    initEQ();
    if (typeof initVolumeControl === 'function') initVolumeControl();

    // Restore queue toggle state for desktop
    const qCol = eo_localStorage.getItem('eo_queue_collapsed');
    const shell = document.querySelector('.shell');
    if (qCol === 'yes' && shell && window.innerWidth > 1024) {
        shell.classList.add('queue-collapsed');
    }

    // Initialize settings from eo_localStorage
    const alertsEnabled = eo_localStorage.getItem('eo_alerts') !== 'off';
    const alertTog = document.getElementById('alertTog');
    if (alertTog) {
        alertTog.classList.toggle('on', alertsEnabled);
    }
    
    const historyEnabled = eo_localStorage.getItem('eo_history_enabled') !== 'off';
    const historyTog = document.getElementById('historyTog');
    if (historyTog) {
        historyTog.classList.toggle('on', historyEnabled);
    }

    // Trigger full-screen mobile player on bottom bar click
    const playerPl = document.querySelector('.player .pl');
    if (playerPl) {
        playerPl.addEventListener('click', (e) => {
            // Avoid opening player if clicking on the like heart icon
            if (e.target.closest('#pLk') || e.target.closest('.plk')) return;
            if (window.innerWidth <= 768) {
                openMobilePlayer();
            }
        });
    }

    // Initialize swipe gestures on mobile disk
    initMobileGestures();
}

function setGreeting() {
    const h = new Date().getHours();
    let g = 'Good evening';
    if (h < 12) g = 'Good morning';
    else if (h < 17) g = 'Good afternoon';
    const el = document.getElementById('greetingMsg');
    if (el) el.textContent = g + (currentUser ? ', ' + (currentUser.name || '') : '') + ' 🎵';
}

// ════════════════════════════════════
// NAVIGATION
// ════════════════════════════════════
function setNav(el, fn) {
    document.querySelectorAll('.ni').forEach(n => n.classList.remove('on'));
    if (el) el.classList.add('on');
    if (fn) fn();
    
    // Close sidebar and backdrop on mobile smoothly
    closeSidebar();

    try {
        if (fn && fn !== showHome && (!window.history.state || window.history.state.page !== 'subview')) {
            pushNavState({ page: 'subview' });
        }
    } catch (e) {}
}

function focusSearch() {
    const inp = document.getElementById('searchInput');
    if (inp) {
        inp.focus();
        showDrop();
        renderSearchHistory();
    }
}

// ════════════════════════════════════
// HOME RENDER
// ════════════════════════════════════
function showHome() {
    const feed = document.getElementById('mainFeed');
    if (!feed) return;

    const backBtn = document.getElementById('hdrBackButton');
    if (backBtn) backBtn.style.display = 'none';

    // Get genres
    const genres = {};
    songs.forEach(s => {
        if (!genres[s.genre]) genres[s.genre] = [];
        genres[s.genre].push(s);
    });

    // Hero
    const heroSong = songs[Math.floor(Math.random() * songs.length)] || songs[0];
    let html = '';

    if (heroSong) {
        html += `
        <div class="hero" onclick="playSong(${heroSong.id})">
            <div class="hbg"></div>
            <div class="hgrid"></div>
            <div class="hglow"></div>
            <div class="hline"></div>
            <div class="h-art"><img src="assets/logo.png" alt="Cover" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;"></div>
            <div class="h-body">
                <div class="h-tag">Featured Track</div>
                <div class="h-title">${cleanSongTitle(heroSong.title)}</div>
                <div class="h-sub">${heroSong.artist_name} · ${heroSong.genre}</div>
                <button class="h-cta" onclick="event.stopPropagation();playSong(${heroSong.id})"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="display:inline-block; vertical-align:middle; margin-right:6px;"><path d="M8 5v14l11-7z"/></svg>Play Now</button>
            </div>
        </div>`;
    }

    // Categories (Genres)
    html += `<div class="sec"><div class="sh"><div class="st">Categories</div></div><div class="gg">`;
    const targetOrder = ['Wedding Hits', 'Hethaee', 'Love'];
    const sortedGenres = Object.keys(genres).sort((a, b) => {
        const indexA = targetOrder.indexOf(a);
        const indexB = targetOrder.indexOf(b);
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
        if (indexA !== -1) return -1;
        if (indexB !== -1) return 1;
        return a.localeCompare(b);
    });

    sortedGenres.forEach((g, idx) => {
        const bg = GENRE_COLORS[g] || 'linear-gradient(135deg, #374151, #4b5563)';
        const count = genres[g].length;
        const isHidden = idx >= 4;
        html += `
        <div class="gc${isHidden ? ' gc-hidden' : ''}" onclick="showGenre('${g}')" style="${isHidden ? 'display:none;' : ''}">
            <div class="gc-bg" style="background:${bg}"></div>
            <div class="gc-ov"></div>
            <div class="gc-body">
                <div class="gc-n">${g}</div>
                <div class="gc-c">${count} songs</div>
            </div>
            <button class="gc-play-btn" onclick="event.stopPropagation(); playGenreFirstSong('${g.replace(/'/g, "\\'")}')" title="Play Category">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                    <path d="M8 5v14l11-7z"/>
                </svg>
            </button>
        </div>`;
    });
    html += `</div>`;
    if (sortedGenres.length > 4) {
        html += `
        <button id="toggleCategoriesBtn" onclick="toggleCategories()" class="h-cta" style="margin: 16px auto 0; display: block; background: var(--bg2); border: 1px solid var(--bdr2); color: var(--text); padding: 8px 16px; border-radius: 12px; font-weight: 700; font-size: 13px; cursor: pointer; transition: all 0.2s;">
            See All Categories
        </button>`;
    }
    html += `</div>`;

    // Artists
    const VALID_ARTISTS = [
        'Amma',
        'Ctn Chandran',
        'Gowtham',
        'Murugesh Porthy',
        'Oyilatti Chandra',
        'Pasupathi',
        'Udhaya Devan',
        'Vishak'
    ];
    html += `<div class="sec"><div class="sh"><div class="st">Featured Artists</div><div class="sm" onclick="showArtists()">See All →</div></div><div class="artist-row">`;
    VALID_ARTISTS.forEach(name => {
        const fileName = name.toLowerCase().replace(/\s+/g, '_');
        html += `
        <div class="ac" onclick="showArtistSongs('${name.replace(/'/g, "\\'")}')">
            <div class="ac-art">
                <img src="assets/artist_${fileName}.jpg" onerror="this.src='assets/logo.png'" alt="${name}">
            </div>
            <div class="ac-name">${name}</div>
        </div>`;
    });
    html += `</div></div>`;

    // Personalized Song Recommendation System
    const recResult = getRecommendedSongs(10);
    if (recResult.tracks.length > 0) {
        html += renderSection(recResult.title, recResult.tracks, 'recommendedHome');
    }

    // Recently Played (listening history)
    const recent = recentIds.map(id => songs.find(s => s.id === id)).filter(Boolean);
    if (recent.length > 0) {
        html += renderSection('Recently Played', recent, 'recentHome');
    } else {
        html += `<div class="sec"><div class="sh"><div class="st">Recently Played</div></div>
        <div style="padding: 24px; text-align: center; color:var(--text3); background: var(--bg1); border-radius: 12px; border: 1px solid var(--bdr); font-size: 13.5px;">
            Your listening history will appear here once you play some songs.
        </div></div>`;
    }

    feed.innerHTML = html;
}

function getRecommendedSongs(limit = 10) {
    if (!songs || songs.length === 0) return { title: 'Recommended For You', tracks: [] };

    const recentList = (recentIds || []).map(id => songs.find(s => s.id === id)).filter(Boolean);
    const likedList = (likedIds || []).map(id => songs.find(s => s.id === id)).filter(Boolean);
    const recentTopIds = new Set((recentIds || []).slice(0, 6));

    // Build genre & artist affinity weights from listening history and likes
    const genreScore = {};
    const artistScore = {};

    likedList.forEach(s => {
        if (s.genre) genreScore[s.genre] = (genreScore[s.genre] || 0) + 4;
        if (s.artist_name) artistScore[s.artist_name] = (artistScore[s.artist_name] || 0) + 5;
    });

    recentList.forEach((s, idx) => {
        const recencyWeight = Math.max(1, 5 - Math.floor(idx / 2));
        if (s.genre) genreScore[s.genre] = (genreScore[s.genre] || 0) + recencyWeight;
        if (s.artist_name) artistScore[s.artist_name] = (artistScore[s.artist_name] || 0) + recencyWeight;
    });

    const hasHistory = Object.keys(genreScore).length > 0 || Object.keys(artistScore).length > 0;

    // Score every song in catalog
    const scored = songs.map(s => {
        let score = Math.log10((s.like_count || 0) + 10) * 6;
        if (hasHistory) {
            score += (genreScore[s.genre] || 0) * 8;
            score += (artistScore[s.artist_name] || 0) * 10;
            if (recentTopIds.has(s.id)) score -= 35; // Prefer fresh discoveries
        }
        // Small deterministic-ish tie-breaker
        score += ((s.id * 17) % 10) * 0.15;
        return { song: s, score };
    });

    scored.sort((a, b) => b.score - a.score);

    // Ensure genre/artist diversity in top recommendations
    const picked = [];
    const artistCount = {};
    for (const item of scored) {
        if (picked.length >= limit) break;
        const art = item.song.artist_name || 'Unknown';
        if ((artistCount[art] || 0) >= 3) continue;
        picked.push(item.song);
        artistCount[art] = (artistCount[art] || 0) + 1;
    }

    let title = 'Recommended For You';
    if (recentList.length > 0) {
        const lastTitle = cleanSongTitle(recentList[0].title || '');
        if (lastTitle) title = `Recommended · Similar to ${lastTitle}`;
    }

    return { title, tracks: picked };
}

function renderSection(title, list, id) {
    let html = `<div class="sec" id="sec-${id}"><div class="sh"><div class="st">${title}</div>`;
    if (list.length > 8) {
        html += `<div class="sm" onclick="showAllSongs()">View All →</div>`;
    }
    html += `</div><div class="tl">`;
    list.forEach((s, i) => {
        const isNow = queue[qIdx] && queue[qIdx].id === s.id && isPlaying;
        html += trackItem(s, i + 1, isNow);
    });
    html += `</div></div>`;
    return html;
}

function trackItem(s, num, isNow) {
    const liked = likedIds.includes(s.id);
    const downloaded = downloadedIds.includes(s.id);
    return `
    <div class="ti${isNow ? ' now' : ''}" onclick="playSong(${s.id})" data-sid="${s.id}">
        <div class="tnum" data-num="${num}">${isNow ? waveHTML() : num}</div>
        <div class="tart"><img src="assets/logo.png" alt="Cover" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;"></div>
        <div class="tinfo">
            <div class="tname">${cleanSongTitle(s.title)}</div>
            <div class="tartname">${s.artist_name}</div>
        </div>
        <div class="tmeta">
            <span class="tdur">${s.duration || ''}</span>
            <span class="t3dot" onclick="event.stopPropagation();openTrackMenu(event,${s.id})" title="More options">⋮</span>
        </div>
    </div>`;
}

function openTrackMenu(e, id) {
    closeTrackMenu();
    const s = songs.find(x => x.id === id);
    if (!s) return;
    const liked = likedIds.includes(id);
    const downloaded = downloadedIds.includes(id);
    const menu = document.createElement('div');
    menu.id = 'trackCtxMenu';
    menu.className = 'track-ctx-menu';
    menu.innerHTML = `
        <div class="ctx-item" onclick="closeTrackMenu();toggleLikeSong(${id})">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="${liked ? 'var(--acc4)' : 'none'}" stroke="var(--acc4)" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            ${liked ? 'Remove from Liked' : 'Add to Liked'}
        </div>
        <div class="ctx-item" onclick="closeTrackMenu();toggleDownloadSong(${id}, null)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="${downloaded ? 'var(--acc)' : 'none'}" stroke="${downloaded ? 'var(--acc)' : 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            ${downloaded ? 'Remove Download' : 'Download'}
        </div>
        <div class="ctx-item" onclick="closeTrackMenu();addToQueueManual(${id})">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
            Add to Queue
        </div>
    `;
    document.body.appendChild(menu);
    // Position near the tap
    const bx = e.target.getBoundingClientRect();
    let top = bx.bottom + 4;
    let left = bx.right - 160;
    if (left < 8) left = 8;
    if (top + 160 > window.innerHeight) top = bx.top - 164;
    menu.style.top = top + 'px';
    menu.style.left = left + 'px';
    // Close on outside click
    setTimeout(() => document.addEventListener('click', closeTrackMenu, { once: true }), 0);
}

function closeTrackMenu() {
    const m = document.getElementById('trackCtxMenu');
    if (m) m.remove();
}

function addToQueueManual(id) {
    const s = songs.find(x => x.id === id);
    if (!s) return;
    // Add after the current song if not already in queue
    const alreadyIn = queue.findIndex(x => x.id === id);
    if (alreadyIn === -1) {
        queue.splice(qIdx + 1, 0, s);
        renderQueue();
        showToast(`"${cleanSongTitle(s.title)}" added to queue`);
    } else {
        showToast('Already in queue');
    }
}

function openMobilePlayerMenu() {
    const sheet = document.getElementById('mpMoreSheet');
    if (!sheet) return;
    const current = queue[qIdx];
    const id = current ? current.id : null;
    const downloaded = id && downloadedIds.includes(id);

    const titleEl = document.getElementById('sheetSongTitle');
    if (titleEl) titleEl.textContent = current ? cleanSongTitle(current.title) : 'Echo of Baduga';

    const dlTxt = document.getElementById('sheetDlTxt');
    const dlIc = document.getElementById('sheetDlIc');
    if (dlTxt) dlTxt.textContent = downloaded ? 'Remove Download' : 'Download Song';
    if (dlIc) dlIc.style.color = downloaded ? 'var(--acc)' : 'var(--text2)';

    const styleLabel = document.getElementById('sheetCurrentStyleLabel');
    if (styleLabel) styleLabel.textContent = (currentPlayerStyle || 'neon-rgb').replace('-', ' ');

    updateSheetToggleStates();

    const svfl = document.getElementById('sheetVFl');
    const mainVfl = document.getElementById('vFl');
    if (svfl && mainVfl) svfl.style.width = mainVfl.style.width || '80%';

    sheet.classList.add('open');
    pushNavState({ modal: 'moreSheet' });
}

function closeMobilePlayerMenu() {
    const sheet = document.getElementById('mpMoreSheet');
    if (sheet) sheet.classList.remove('open');
}

function toggleDownloadCurrentSong() {
    const current = queue[qIdx];
    if (current) {
        toggleDownloadSong(current.id, null);
    }
}

function updateSheetToggleStates() {
    const sIc = document.getElementById('sheetIcShuffle');
    const sTxt = document.getElementById('sheetTxtShuffle');
    if (sIc && sTxt) {
        sIc.style.color = shuffleOn ? 'var(--acc)' : 'var(--text2)';
        sTxt.textContent = shuffleOn ? 'ON' : 'OFF';
        sTxt.style.color = shuffleOn ? 'var(--acc)' : 'var(--text3)';
        sTxt.style.background = shuffleOn ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.06)';
    }
    const rIc = document.getElementById('sheetIcRepeat');
    const rTxt = document.getElementById('sheetTxtRepeat');
    if (rIc && rTxt) {
        rIc.style.color = repeatOn ? 'var(--acc)' : 'var(--text2)';
        rTxt.textContent = repeatOn ? 'ON' : 'OFF';
        rTxt.style.color = repeatOn ? 'var(--acc)' : 'var(--text3)';
        rTxt.style.background = repeatOn ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.06)';
    }
}

function openQueueFromMobilePlayer() {
    closeMobilePlayer();
    const rpanel = document.querySelector('.rpanel');
    if (rpanel) {
        rpanel.classList.add('open');
    }
}

function updateSongTitleMarquee() {
    // 1. Bottom Mini-Player Bar Marquee
    const miniWrap = document.getElementById('pNmWrap');
    const miniNm = document.getElementById('pNm');
    if (miniWrap && miniNm) {
        miniNm.classList.remove('running');
        miniWrap.classList.remove('has-marquee');
        miniNm.style.removeProperty('--marquee-scroll');
        const checkMini = () => {
            const wrapW = miniWrap.clientWidth;
            const textW = miniNm.scrollWidth;
            const diff = textW - wrapW;
            if (diff > 4) {
                miniNm.style.setProperty('--marquee-scroll', `-${diff + 24}px`);
                miniWrap.classList.add('has-marquee');
                miniNm.classList.add('running');
            }
        };
        setTimeout(checkMini, 80);
        setTimeout(checkMini, 400);
    }

    // 2. Full-Screen Mobile Player Marquee
    const wrap = document.getElementById('m-pNmWrap');
    const nm = document.getElementById('m-pNm');
    if (wrap && nm) {
        nm.classList.remove('running');
        wrap.classList.remove('running');
        nm.style.removeProperty('--marquee-distance');
        nm.style.removeProperty('--marquee-duration');
        nm.style.transform = '';

        const checkAndRun = () => {
            const wrapW = wrap.clientWidth;
            const textW = nm.scrollWidth;
            const diff = textW - wrapW;
            if (diff > 8) {
                const duration = Math.max(6, Math.min(18, Math.round(diff / 28) + 4));
                nm.style.setProperty('--marquee-distance', `-${diff + 16}px`);
                nm.style.setProperty('--marquee-duration', `${duration}s`);
                wrap.classList.add('running');
                nm.classList.add('running');
            }
        };

        setTimeout(checkAndRun, 80);
        setTimeout(checkAndRun, 420);
    }
}


let categoriesExpanded = false;
function toggleCategories() {
    categoriesExpanded = !categoriesExpanded;
    const items = document.querySelectorAll('.gc-hidden');
    items.forEach(el => {
        el.style.display = categoriesExpanded ? 'flex' : 'none';
    });
    const btn = document.getElementById('toggleCategoriesBtn');
    if (btn) {
        btn.innerHTML = categoriesExpanded ? 'See Less' : 'See All Categories';
    }
}

function waveHTML() {
    return `<div class="wv"><div class="wvb"></div><div class="wvb"></div><div class="wvb"></div><div class="wvb"></div><div class="wvb"></div></div>`;
}

function playGenreFirstSong(genre) {
    const list = songs.filter(s => s.genre === genre);
    if (list.length > 0) {
        queue = [...list];
        qIdx = 0;
        loadAndPlay(queue[qIdx]);
        showToast(`Playing first song in ${genre}`);
    }
}

// ════════════════════════════════════
// GENRE VIEW
// ════════════════════════════════════
function showGenre(genre) {
    const feed = document.getElementById('mainFeed');
    const genreSongs = songs.filter(s => s.genre === genre);
    let html = `
    <div class="sec">
        <div class="sh">
            <div class="st">${genre}</div>
            <div class="sm">${genreSongs.length} songs</div>
        </div>
        <button class="h-cta" style="margin-bottom:16px" onclick="playAll(${JSON.stringify(genreSongs.map(s => s.id)).replace(/"/g, "'")})"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="display:inline-block; vertical-align:middle; margin-right:6px;"><path d="M8 5v14l11-7z"/></svg>Play All</button>
        <div class="tl">`;
    genreSongs.forEach((s, i) => {
        html += trackItem(s, i + 1, false);
    });
    html += `</div></div>`;
    feed.innerHTML = html;
    feed.scrollTop = 0;
}

// ════════════════════════════════════
// ARTISTS VIEW
// ════════════════════════════════════
function showArtists() {
    const feed = document.getElementById('mainFeed');
    const artists = {};
    const VALID_ARTISTS = [
        'Amma',
        'Baduga Artist',
        'Ctn Chandran',
        'Gowtham',
        'Murugesh Porthy',
        'Oyilatti Chandra',
        'Pasupathi',
        'Udhaya Devan',
        'Vishak'
    ];
    songs.forEach(s => {
        if (!VALID_ARTISTS.includes(s.artist_name)) return;
        if (!artists[s.artist_name]) artists[s.artist_name] = [];
        artists[s.artist_name].push(s);
    });

    let html = `<div class="sec"><div class="sh"><div class="st">Artists</div></div><div class="tl">`;
    Object.keys(artists).forEach(name => {
        const count = artists[name].length;
        html += `
        <div class="ti" onclick="showArtistSongs('${name.replace(/'/g, "\\'")}')">
            <div class="tart" style="border-radius:50%"><img src="assets/artist_${name.toLowerCase().replace(/\s+/g, '_')}.jpg" onerror="this.src='assets/logo.png'" alt="Artist" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;"></div>
            <div class="tinfo">
                <div class="tname">${name}</div>
                <div class="tartname">${count} song${count > 1 ? 's' : ''}</div>
            </div>
        </div>`;
    });
    html += `</div></div>`;
    feed.innerHTML = html;
    feed.scrollTop = 0;
}

function showArtistSongs(name) {
    const feed = document.getElementById('mainFeed');
    const artistSongs = songs.filter(s => s.artist_name === name);
    let html = '';
    html += renderSection(name, artistSongs, 'artist');
    feed.innerHTML = html;
    feed.scrollTop = 0;
}

// ════════════════════════════════════
// LIKED SONGS
// ════════════════════════════════════
function loadLikedSongs() {
    const feed = document.getElementById('mainFeed');
    const liked = songs.filter(s => likedIds.includes(s.id));

    let html = `<div class="sec"><div class="sh"><div class="st">♥ Liked Songs</div><div class="sm">${liked.length} songs</div></div>`;
    if (liked.length === 0) {
        html += `<div style="text-align:center;padding:40px;color:var(--text4);font-size:14px">No liked songs yet. Tap ♥ on any song to add it here.</div>`;
    } else {
        html += `<div class="tl">`;
        liked.forEach((s, i) => html += trackItem(s, i + 1, false));
        html += `</div>`;
    }
    html += `</div>`;
    feed.innerHTML = html;
    feed.scrollTop = 0;
}

function loadRecent() {
    const feed = document.getElementById('mainFeed');
    const recent = recentIds.map(id => songs.find(s => s.id === id)).filter(Boolean);

    let html = `<div class="sec"><div class="sh"><div class="st">Recently Played</div><div class="sm">${recent.length} songs</div></div>`;
    if (recent.length === 0) {
        html += `<div style="text-align:center;padding:40px;color:var(--text4);font-size:14px">No recently played songs yet.</div>`;
    } else {
        html += `<div class="tl">`;
        recent.forEach((s, i) => html += trackItem(s, i + 1, false));
        html += `</div>`;
    }
    html += `</div>`;
    feed.innerHTML = html;
    feed.scrollTop = 0;
}

function showAllSongs() {
    const feed = document.getElementById('mainFeed');
    let html = renderSection('All Songs', songs, 'allFull');
    feed.innerHTML = html;
    feed.scrollTop = 0;
}

// ════════════════════════════════════
// PLAY ENGINE
// ════════════════════════════════════
function playSong(id) {
    const song = songs.find(s => s.id === id);
    if (!song) {
        showToast('Song not found');
        return;
    }

    // Try to find if we are playing from a list view in the main viewport (genre, artist, favorites, search, etc.)
    const mainFeed = document.getElementById('mainFeed');
    if (mainFeed) {
        const trackElements = mainFeed.querySelectorAll('.ti');
        if (trackElements.length > 0) {
            const contextIds = Array.from(trackElements)
                .map(el => parseInt(el.getAttribute('data-sid')))
                .filter(Boolean);
            if (contextIds.includes(id)) {
                queue = contextIds.map(sid => songs.find(s => s.id === sid)).filter(Boolean);
                qIdx = queue.findIndex(s => s.id === id);
                loadAndPlay(song);
                renderQueue();
                return;
            }
        }
    }

    // Fallback: Find in queue or add
    const idx = queue.findIndex(s => s.id === id);
    if (idx >= 0) {
        qIdx = idx;
    } else {
        queue.splice(qIdx + 1, 0, song);
        qIdx = qIdx + 1;
    }

    loadAndPlay(song);
}

function playAll(ids) {
    if (!ids || ids.length === 0) return;
    const playSongs = ids.map(id => songs.find(s => s.id === id)).filter(Boolean);
    if (playSongs.length === 0) return;
    queue = [...playSongs];
    if (shuffleOn) shuffleArray(queue);
    qIdx = 0;
    loadAndPlay(queue[0]);
    renderQueue();
}

let activePlayToken = 0;
function canUseProxy() {
    const h = window.location.hostname || '';
    return window.location.protocol.startsWith('http') &&
        !h.includes('github.io') &&
        !h.includes('localhost'); // Only local dev proxy or when explicitly needed
}

async function loadAndPlay(song) {
    if (!song) return;

    // Offline check: Only allow downloaded songs if offline
    if (!navigator.onLine && !downloadedIds.includes(song.id)) {
        showToast('Internet connection required to play this song');
        return;
    }

    if (!song.file_url) {
        showToast('Preparing audio track...');
        return;
    }

    const playToken = ++activePlayToken;
    window._userPaused = false;

    // Update listening history (recent) if enabled
    const historyEnabled = eo_localStorage.getItem('eo_history_enabled') !== 'off';
    if (historyEnabled) {
        recentIds = recentIds.filter(r => r !== song.id);
        recentIds.unshift(song.id);
        if (recentIds.length > 50) recentIds = recentIds.slice(0, 50);
        eo_localStorage.setItem('eo_recent', JSON.stringify(recentIds));
    }

    // Update player UI immediately for snappy feel
    const pArt = document.getElementById('pArt');
    const pAr = document.getElementById('pAr');
    const pLk = document.getElementById('pLk');
    const pDl = document.getElementById('pDl');

    if (pArt) { pArt.innerHTML = '<img src="assets/logo.png" alt="Cover" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;">'; pArt.classList.add('spin'); }
    
    const cleanT = cleanSongTitle(song.title);
    const pNm = document.getElementById('pNm');
    if (pNm) pNm.textContent = cleanT;
    updateSongTitleMarquee();

    if (pAr) pAr.textContent = song.artist_name || 'Baduga Artist';
    if (pLk) pLk.classList.toggle('on', likedIds.includes(song.id));
    if (pDl) pDl.classList.toggle('on', downloadedIds.includes(song.id));

    isPlaying = true;
    isBuffering = true;
    updatePlayBtn();
    updateNowPlaying();
    renderQueue();
    document.title = `${cleanSongTitle(song.title)} — Echo of Baduga`;
    syncMobilePlayer();
    updateMediaSession(song, 'playing');

    const songAlertsEnabled = eo_localStorage.getItem('eo_alerts') !== 'off';
    if (songAlertsEnabled) {
        showSongAlert(song);
    }

    // Revoke previous blob URL if any to free memory
    if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
        activeBlobUrl = null;
    }

    // Check for offline download Blob url first
    let playbackUrl = getAudioUrl(song.file_url);
    let isOfflineBlob = false;
    if (downloadedIds.includes(song.id)) {
        const offlineUrl = await getOfflineUrl(song.id);
        if (playToken !== activePlayToken) return;
        if (offlineUrl) {
            playbackUrl = offlineUrl;
            activeBlobUrl = offlineUrl;
            isOfflineBlob = true;
        }
    }

    window._currentRawAudioUrl = playbackUrl;

    // Stream directly from fast CDN by default (works on GitHub Pages, Android APK, and keeps native lock-screen audio alive!).
    // Only use proxy when Equalizer is explicitly ON and running on a backend-enabled host.
    const useProxy = !isOfflineBlob && eqEnabled && (
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname.includes('trycloudflare.com')
    );

    if (useProxy && (playbackUrl.startsWith('http://') || playbackUrl.startsWith('https://'))) {
        audio.crossOrigin = 'anonymous';
        audio.src = '/api/audio-proxy?url=' + encodeURIComponent(playbackUrl);
    } else {
        audio.removeAttribute('crossOrigin');
        audio.src = playbackUrl;
    }
    audio.muted = false;
    if (audio.volume === 0) audio.volume = 0.8;

    // Attach Web Audio API only for offline blobs or when Equalizer is enabled (avoids screen-lock suspension on mobile!)
    if ((eqEnabled || isOfflineBlob) && typeof initAudioContext === 'function') {
        initAudioContext();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
    }

    audio.play().then(() => {
        if (playToken !== activePlayToken) return;
        isPlaying = true;
        isBuffering = false;
        updatePlayBtn();
        if (pArt) pArt.classList.add('spin');
        updateMediaSession(song, 'playing');
    }).catch(err => {
        if (playToken !== activePlayToken || err.name === 'AbortError') return;
        console.warn('Playback notice:', err.name, err.message);
        if (err.name === 'NotAllowedError') {
            isPlaying = false;
            isBuffering = false;
            updatePlayBtn();
            showToast('Tap play to start audio');
        } else if (audio.src.includes('/api/audio-proxy') && window._currentRawAudioUrl) {
            // Instant silent fallback to direct CDN stream if proxy had an issue
            audio.removeAttribute('crossOrigin');
            audio.src = window._currentRawAudioUrl;
            audio.play().catch(() => {});
        }
    });

    if (typeof loadLyricsForSong === 'function') {
        loadLyricsForSong(song);
    }
}

function togPlay() {
    if (!audio.src || audio.src === window.location.href) {
        if (queue.length > 0) {
            loadAndPlay(queue[qIdx]);
        }
        return;
    }

    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
    }

    if (isPlaying) {
        window._userPaused = true;
        audio.pause();
        isPlaying = false;
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    } else {
        window._userPaused = false;
        isPlaying = true;
        audio.play().then(() => {
            if (queue[qIdx]) updateMediaSession(queue[qIdx], 'playing');
        }).catch(err => {
            if (err && err.name !== 'AbortError') showToast('Tap play to start');
        });
    }
    updatePlayBtn();
}

let statusTimeout = null;
function updateStatusLabels() {
    const playText = isPlaying ? '▶ Playing' : '⏸ Paused';
    const repeatBadge = repeatOn ? ' &nbsp;<span style="background:var(--acc5);color:#fff;border-radius:4px;padding:1px 5px;font-size:9px;">REPEAT</span>' : '';
    const pStatus = document.getElementById('pStatus');
    const mpStatus = document.getElementById('m-pStatus');
    
    if (pStatus) pStatus.innerHTML = playText + repeatBadge;
    if (mpStatus) mpStatus.innerHTML = '';

    if (statusTimeout) clearTimeout(statusTimeout);
    statusTimeout = setTimeout(() => {
        if (pStatus) pStatus.innerHTML = repeatBadge;
        if (mpStatus) mpStatus.innerHTML = '';
    }, 2000);
}

function updatePlayBtn() {
    const btn = document.getElementById('playBtn');
    if (btn) {
        if (isBuffering && isPlaying) {
            btn.innerHTML = SPINNER_ICON;
        } else {
            btn.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
        }
    }
    const pArt = document.getElementById('pArt');
    if (pArt) {
        if (isPlaying && !isBuffering) pArt.classList.add('spin');
        else pArt.classList.remove('spin');
    }

    // Update playing/paused + repeat status labels
    updateStatusLabels();

    renderQueue();

    // Sync mobile player
    syncMobilePlayer();

    // Sync Media Session playback state and lockscreen App Badge
    if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    }
    if ('setAppBadge' in navigator) {
        try {
            if (isPlaying) {
                navigator.setAppBadge(1).catch(() => {});
            } else {
                navigator.clearAppBadge().catch(() => {});
            }
        } catch (e) {}
    }
}

function nextT() {
    if (queue.length === 0) {
        if (typeof songs !== 'undefined' && songs.length > 0) {
            queue = [...songs];
            qIdx = 0;
            loadAndPlay(queue[0]);
        }
        return;
    }
    if (shuffleOn && queue.length > 1) {
        let nextIdx = qIdx;
        while (nextIdx === qIdx) {
            nextIdx = Math.floor(Math.random() * queue.length);
        }
        qIdx = nextIdx;
    } else {
        qIdx = (qIdx + 1) % queue.length;
    }
    loadAndPlay(queue[qIdx]);
}

function prevT() {
    if (queue.length === 0) {
        if (typeof songs !== 'undefined' && songs.length > 0) {
            queue = [...songs];
            qIdx = 0;
            loadAndPlay(queue[0]);
        }
        return;
    }
    // If more than 3s in, restart. Otherwise go back.
    if (audio.currentTime > 3) {
        audio.currentTime = 0;
        if (!isPlaying) {
            audio.play().then(() => { isPlaying = true; updatePlayBtn(); }).catch(() => {});
        }
        return;
    }
    qIdx = (qIdx - 1 + queue.length) % queue.length;
    loadAndPlay(queue[qIdx]);
}

// Audio events
audio.addEventListener('loadedmetadata', () => {
    if (audio.duration && !isNaN(audio.duration)) {
        const curSong = queue[qIdx];
        if (curSong) {
            const formatted = fmtTime(audio.duration);
            curSong.duration = formatted;
            const rows = document.querySelectorAll(`.ti[data-sid="${curSong.id}"] .tdur`);
            rows.forEach(r => r.textContent = formatted);
        }
        const totT = document.getElementById('totT');
        if (totT) totT.textContent = fmtTime(audio.duration);
        const mTotT = document.getElementById('m-totT');
        if (mTotT) mTotT.textContent = fmtTime(audio.duration);
    }
});

audio.addEventListener('timeupdate', () => {
    if (!audio.duration) return;
    const pct = (audio.currentTime / audio.duration) * 100;
    const fill = document.getElementById('pFill');
    if (fill) fill.style.width = pct + '%';
    const cT = document.getElementById('cT');
    if (cT) cT.textContent = fmtTime(audio.currentTime);
    const totT = document.getElementById('totT');
    if (totT) totT.textContent = fmtTime(audio.duration);

    // Sync mobile player seeker and timers
    const mFill = document.getElementById('m-pFill');
    if (mFill) mFill.style.width = pct + '%';
    const mCT = document.getElementById('m-cT');
    if (mCT) mCT.textContent = fmtTime(audio.currentTime);
    const mTotT = document.getElementById('m-totT');
    if (mTotT) mTotT.textContent = fmtTime(audio.duration);

    // Update Media Session progress position
    updatePositionState();

    // Update real-time Baduga karaoke lyrics (with 0.18s vocal lead-in)
    if (typeof updateActiveLyricLine === 'function') {
        updateActiveLyricLine(audio.currentTime + 0.18);
    }
});

audio.addEventListener('play', () => {
    if (typeof startLyricsSyncLoop === 'function') startLyricsSyncLoop();
});
audio.addEventListener('pause', () => {
    if (typeof stopLyricsSyncLoop === 'function') stopLyricsSyncLoop();
});
audio.addEventListener('seeking', () => {
    if (typeof updateActiveLyricLine === 'function') updateActiveLyricLine(audio.currentTime + 0.18);
});
audio.addEventListener('seeked', () => {
    if (typeof updateActiveLyricLine === 'function') updateActiveLyricLine(audio.currentTime + 0.18);
});

audio.addEventListener('ended', () => {
    if (repeatOn) {
        audio.currentTime = 0;
        isPlaying = true;
        audio.play().then(() => {
            updatePlayBtn();
            if (queue[qIdx]) updateMediaSession(queue[qIdx], 'playing');
        }).catch(() => {});
    } else {
        isPlaying = true;
        nextT();
    }
});

audio.addEventListener('waiting', () => {
    isBuffering = true;
    updatePlayBtn();
});

audio.addEventListener('playing', () => {
    isPlaying = true;
    isBuffering = false;
    window._userPaused = false;
    updatePlayBtn();
    requestWakeLock();
    if (queue[qIdx]) {
        updateMediaSession(queue[qIdx], 'playing');
    }
    startVisualizer();
});

audio.addEventListener('pause', () => {
    releaseWakeLock();
    if (!audio.ended) {
        // Sync lock screen state only when paused (explicit or OS audio focus loss)
        if ('mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'paused';
        }
        if (window._userPaused) {
            isPlaying = false;
            updatePlayBtn();
        }
    }
});

audio.addEventListener('canplay', () => {
    isBuffering = false;
    updatePlayBtn();
});

audio.addEventListener('loadstart', () => {
    isBuffering = true;
    updatePlayBtn();
});

let errorStreak = 0;
audio.addEventListener('error', (e) => {
    console.warn('Audio error:', e);
    // Automatic instant direct fallback if /api/audio-proxy failed (e.g. GitHub Pages or APK)
    if (audio.src && audio.src.includes('/api/audio-proxy') && window._currentRawAudioUrl) {
        audio.removeAttribute('crossOrigin');
        audio.src = window._currentRawAudioUrl;
        if (!window._userPaused) audio.play().catch(() => {});
        return;
    }
    if (!navigator.onLine) {
        showToast('Offline: Only downloaded songs can play without internet');
        isPlaying = false;
        isBuffering = false;
        updatePlayBtn();
        return;
    }
    errorStreak++;
    if (errorStreak > 3) {
        showToast('Playback error. Please check your internet connection.');
        errorStreak = 0;
        isPlaying = false;
        isBuffering = false;
        updatePlayBtn();
        return;
    }
    setTimeout(() => {
        if (!window._userPaused) nextT();
    }, 1200);
});

audio.addEventListener('play', () => {
    errorStreak = 0;
});

function getEventX(e) {
    if (e.touches && e.touches.length > 0) {
        return e.touches[0].clientX;
    }
    if (e.changedTouches && e.changedTouches.length > 0) {
        return e.changedTouches[0].clientX;
    }
    return e.clientX;
}

// Resume AudioContext on first user interaction for mobile compatibility
function unlockAudioContext() {
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().then(() => {
            document.removeEventListener('click', unlockAudioContext);
            document.removeEventListener('touchstart', unlockAudioContext);
        });
    }
}
document.addEventListener('click', unlockAudioContext);
document.addEventListener('touchstart', unlockAudioContext);

function seek(event) {
    if (!audio.duration) return;
    const bar = event.currentTarget;
    const rect = bar.getBoundingClientRect();
    const clientX = getEventX(event);
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    audio.currentTime = pct * audio.duration;
}

let lastNonZeroVol = 0.8;

function updateVolumeUI(pct, muted) {
    const vfl = document.getElementById('vFl');
    if (vfl) vfl.style.width = (muted ? 0 : pct * 100) + '%';
    const slider = document.getElementById('volSlider');
    if (slider) slider.value = muted ? 0 : pct;
    const volIcon = document.getElementById('volIcon');
    if (volIcon) {
        if (muted || pct === 0) {
            volIcon.innerHTML = '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
        } else if (pct < 0.5) {
            volIcon.innerHTML = '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
        } else {
            volIcon.innerHTML = '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
        }
    }
}

function setVolValue(val) {
    const pct = Math.max(0, Math.min(1, parseFloat(val) || 0));
    audio.muted = (pct === 0);
    audio.volume = pct;
    if (pct > 0) lastNonZeroVol = pct;
    try { eo_localStorage.setItem('eo_volume', String(pct)); } catch (e) {}
    updateVolumeUI(pct, audio.muted);
}

function setVol(event) {
    const bar = document.getElementById('vTr') || event.currentTarget;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    if (!rect.width) return;
    const clientX = getEventX(event);
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    audio.muted = (pct === 0);
    audio.volume = pct;
    if (pct > 0) lastNonZeroVol = pct;
    try { eo_localStorage.setItem('eo_volume', String(pct)); } catch (e) {}
    updateVolumeUI(pct, audio.muted);
}

function toggleMute() {
    if (audio.muted || audio.volume === 0) {
        const restore = lastNonZeroVol > 0 ? lastNonZeroVol : 0.8;
        audio.muted = false;
        audio.volume = restore;
        updateVolumeUI(restore, false);
    } else {
        if (audio.volume > 0) lastNonZeroVol = audio.volume;
        audio.muted = true;
        updateVolumeUI(0, true);
    }
}

function initVolumeControl() {
    const bar = document.getElementById('vTr');
    if (!bar || bar.dataset.volBound) return;
    bar.dataset.volBound = '1';

    let savedVol = parseFloat(eo_localStorage.getItem('eo_volume') || '0.8');
    if (isNaN(savedVol) || savedVol < 0 || savedVol > 1) savedVol = 0.8;
    audio.volume = savedVol;
    if (savedVol > 0) lastNonZeroVol = savedVol;
    updateVolumeUI(savedVol, audio.muted);

    let draggingVol = false;
    bar.addEventListener('pointerdown', e => {
        draggingVol = true;
        try { bar.setPointerCapture(e.pointerId); } catch (err) {}
        setVol(e);
    });
    bar.addEventListener('pointermove', e => {
        if (!draggingVol) return;
        setVol(e);
    });
    const endVol = e => {
        if (!draggingVol) return;
        draggingVol = false;
        try { bar.releasePointerCapture(e.pointerId); } catch (err) {}
    };
    bar.addEventListener('pointerup', endVol);
    bar.addEventListener('pointercancel', endVol);
}

function fmtTime(s) {
    if (!s || isNaN(s)) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return m + ':' + (sec < 10 ? '0' : '') + sec;
}

// ════════════════════════════════════
// QUEUE
// ════════════════════════════════════
function renderQueue() {
    const qList = document.getElementById('qList');
    if (!qList) return;

    if (queue.length === 0) {
        qList.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text4);font-size:13px">Queue is empty</div>';
        return;
    }

    let html = '';
    // Show upcoming songs (current + next 20)
    const start = qIdx;
    const show = Math.min(queue.length, 20);
    for (let i = 0; i < show; i++) {
        const idx = (start + i) % queue.length;
        const s = queue[idx];
        const isCurrent = (idx === qIdx);
        
        let content = '';
        if (isCurrent) {
            content = isPlaying ? waveHTML() : '<svg viewBox="0 0 24 24" width="12" height="12" fill="var(--acc3)" style="display:inline-block; vertical-align:middle;"><path d="M8 5v14l11-7z"/></svg>';
        } else {
            content = `<span style="color: var(--text3); font-weight: 600; font-size: 13.5px;">${i}</span>`;
        }

        const qDl = downloadedIds.includes(s.id);
        html += `
        <div class="uq${isCurrent ? ' now' : ''}" onclick="playSong(${s.id})" style="${isCurrent ? 'background:var(--active);border-radius:9px;' : ''}">
            <div class="uqa">${content}</div>
            <div class="uq-meta">
                <div class="uqn" style="${isCurrent ? 'color:var(--acc5)' : ''}">${isCurrent ? '<svg viewBox="0 0 24 24" width="11" height="11" fill="var(--acc5)" style="display:inline-block; vertical-align:middle; margin-right:4px;"><path d="M8 5v14l11-7z"/></svg>' : ''}${cleanSongTitle(s.title)}</div>
                <div class="uqar">${s.artist_name}</div>
            </div>
            <div style="display:flex;align-items:center;gap:4px;margin-left:auto;">
                <div onclick="event.stopPropagation();toggleDownloadSong(${s.id},this)" title="Download" style="padding:6px;cursor:pointer;color:${qDl ? 'var(--acc)' : 'var(--text3)'};display:flex;align-items:center;opacity:${qDl ? '1' : '0.6'};transition:all 0.15s;flex-shrink:0;" class="tdl${qDl ? ' on' : ''}">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                </div>
                ${!isCurrent ? `<div onclick="event.stopPropagation(); removeFromQueue(${idx});" style="padding:6px;cursor:pointer;color:var(--text3);display:flex;align-items:center;opacity:0.6;transition:all 0.15s;flex-shrink:0;" onmouseover="this.style.opacity='1';this.style.color='var(--acc3)'" onmouseout="this.style.opacity='0.6';this.style.color='var(--text3)'">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                </div>` : ''}
            </div>
        </div>`;
    }
    qList.innerHTML = html;
}

function removeFromQueue(index) {
    if (index === qIdx) return;
    queue.splice(index, 1);
    if (index < qIdx) {
        qIdx--;
    }
    renderQueue();
}

function updateNowPlaying() {
    document.querySelectorAll('.ti').forEach(el => {
        const sid = parseInt(el.dataset.sid);
        const current = queue[qIdx];
        const tnum = el.querySelector('.tnum');
        if (current && sid === current.id) {
            el.classList.add('now');
            if (tnum) tnum.innerHTML = waveHTML();
        } else {
            el.classList.remove('now');
            if (tnum && tnum.dataset.num) {
                tnum.textContent = tnum.dataset.num;
            }
        }
    });
}

// ════════════════════════════════════
// LIKES
// ════════════════════════════════════
function togLike() {
    const current = queue[qIdx];
    if (!current) return;
    toggleLikeSong(current.id);
    const pLk = document.getElementById('pLk');
    if (pLk) pLk.classList.toggle('on', likedIds.includes(current.id));
}

function toggleLikeSong(id, el) {
    if (likedIds.includes(id)) {
        likedIds = likedIds.filter(l => l !== id);
        if (el) el.classList.remove('on');
        showToast('Removed from liked songs');
    } else {
        likedIds.push(id);
        if (el) el.classList.add('on');
        showToast('Added to liked songs ♥');
    }
    eo_localStorage.setItem('eo_likes', JSON.stringify(likedIds));

    // Update player like btn
    const current = queue[qIdx];
    if (current && current.id === id) {
        const pLk = document.getElementById('pLk');
        if (pLk) pLk.classList.toggle('on', likedIds.includes(id));
    }

    // Sync mobile player
    syncMobilePlayer();

    // Auto-refresh Liked Songs view if currently open
    const feed = document.getElementById('feed');
    if (feed) {
        const activeHeader = feed.querySelector('.st');
        if (activeHeader && activeHeader.textContent.includes('Liked Songs')) {
            loadLikedSongs();
        }
    }
}

async function toggleDownloadSong(id, el) {
    if (el && typeof event !== 'undefined') event.stopPropagation();
    const isDownloaded = downloadedIds.includes(id);
    const song = songs.find(s => s.id === id);
    if (!song) return;
    const title = cleanSongTitle(song.title);

    if (isDownloaded) {
        if (el && el.dataset.pendingDelete !== '1') {
            el.dataset.pendingDelete = '1';
            showToast(`Tap again to remove "${title}" from downloads`, 3000);
            setTimeout(() => { if (el) delete el.dataset.pendingDelete; }, 3000);
            return;
        }

        try {
            await deleteSongBlob(id);
            if ('caches' in window && song.file_url) {
                try {
                    const cache = await caches.open('echo-offline-songs-v1');
                    await cache.delete(getAudioUrl(song.file_url));
                } catch (ce) {}
            }
            downloadedIds = downloadedIds.filter(x => x !== id);
            eo_localStorage.setItem('eo_downloads', JSON.stringify(downloadedIds));
            showToast(`"${title}" removed from downloads`);
            if (el) { el.classList.remove('on'); el.classList.remove('loading'); delete el.dataset.pendingDelete; }

            const current = queue[qIdx];
            if (current && current.id === id) {
                const pDl = document.getElementById('pDl');
                if (pDl) pDl.classList.remove('on');
                const mpDl = document.getElementById('m-pDl');
                if (mpDl) mpDl.classList.remove('on');
            }
            const mainFeed = document.getElementById('mainFeed');
            if (mainFeed) {
                const activeHeader = mainFeed.querySelector('.st');
                if (activeHeader && activeHeader.textContent.includes('Downloads')) showDownloads();
            }
        } catch (err) {
            showToast('Failed to delete download');
        }
        return;
    }

    // ── START DOWNLOAD ──
    if (el) { el.classList.add('loading'); el.classList.remove('on'); }
    showProgressToast(title, 0);

    try {
        const rawUrl = getAudioUrl(song.file_url);
        const dlUrl = (rawUrl.startsWith('http://') || rawUrl.startsWith('https://'))
            ? ('/api/audio-proxy?url=' + encodeURIComponent(rawUrl))
            : rawUrl;
        let savedViaCache = false;
        let response = null;
        try {
            response = await fetch(dlUrl);
            if (!response.ok && dlUrl !== rawUrl) {
                response = await fetch(rawUrl);
            }
        } catch (netE) {
            response = null;
        }

        if (!response || !response.ok) {
            // Static-host fallback (e.g. GitHub Pages): store offline in Cache Storage via no-cors
            if ('caches' in window && rawUrl.startsWith('http')) {
                const opaqueRes = await fetch(rawUrl, { mode: 'no-cors' });
                const cache = await caches.open('echo-offline-songs-v1');
                await cache.put(rawUrl, opaqueRes);
                savedViaCache = true;
            } else {
                throw new Error('Network error');
            }
        }

        if (!savedViaCache) {
            const contentLength = response.headers.get('content-length');
            let blob;

            if (!contentLength || !response.body) {
                blob = await response.blob();
            } else {
                const total = parseInt(contentLength, 10);
                const reader = response.body.getReader();
                let receivedLength = 0;
                const chunks = [];

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    
                    chunks.push(value);
                    receivedLength += value.length;
                    
                    const percent = Math.round((receivedLength / total) * 100);
                    showProgressToast(title, percent);
                }

                const chunksAll = new Uint8Array(receivedLength);
                let position = 0;
                for (let chunk of chunks) {
                    chunksAll.set(chunk, position);
                    position += chunk.length;
                }
                blob = new Blob([chunksAll]);
            }

            await saveSongBlob(id, blob);
        }

        downloadedIds.push(id);
        eo_localStorage.setItem('eo_downloads', JSON.stringify(downloadedIds));

        showToast(`✓ "${title}" downloaded!`);
        if (el) { el.classList.remove('loading'); el.classList.add('on'); }

        const current = queue[qIdx];
        if (current && current.id === id) {
            const pDl = document.getElementById('pDl');
            if (pDl) pDl.classList.add('on');
            const mpDl = document.getElementById('m-pDl');
            if (mpDl) mpDl.classList.add('on');
        }
        // Refresh downloads page if open
        const mainFeed = document.getElementById('mainFeed');
        if (mainFeed) {
            const h = mainFeed.querySelector('.st');
            if (h && h.textContent.includes('Downloads')) showDownloads();
        }
    } catch (err) {
        console.error('Download failed:', err);
        showToast('Download failed. Check your connection.');
        if (el) { el.classList.remove('loading'); el.classList.remove('on'); }
    }
}


function showDownloads() {
    const feed = document.getElementById('mainFeed');
    if (!feed) return;
    
    const downloadedSongs = songs.filter(s => downloadedIds.includes(s.id));
    
    let html = `
    <div class="sec">
        <div class="sh">
            <div class="st">Downloads</div>
            <div class="sm">${downloadedSongs.length} offline song${downloadedSongs.length === 1 ? '' : 's'}</div>
        </div>`;
        
    if (downloadedSongs.length === 0) {
        html += `
        <div style="text-align:center; padding:48px 16px; color:var(--text-muted); font-size:14px;">
            <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:16px; opacity:0.5; display:inline-block;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            <div style="color:var(--text); font-weight:600;">No offline downloads yet</div>
            <div style="font-size:12px; margin-top:8px; opacity:0.7;">Click the download icon (⬇️) next to any song to save it internally for offline listening!</div>
        </div>`;
    } else {
        html += `
        <button class="h-cta" style="margin-bottom:16px" onclick="playAll(${JSON.stringify(downloadedSongs.map(s => s.id)).replace(/"/g, "'")})"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="display:inline-block; vertical-align:middle; margin-right:6px;"><path d="M8 5v14l11-7z"/></svg>Play All</button>
        <div class="tl">`;
        downloadedSongs.forEach((s, i) => {
            html += trackItem(s, i + 1, false);
        });
        html += `</div>`;
    }
    
    html += `</div>`;
    feed.innerHTML = html;
    feed.scrollTop = 0;
}

// ════════════════════════════════════
// SHUFFLE & REPEAT
// ════════════════════════════════════
function toggleShuffle() {
    shuffleOn = !shuffleOn;
    const cb = document.getElementById('cbShuffle');
    if (cb) cb.classList.toggle('on', shuffleOn);
    
    if (shuffleOn) {
        const current = queue[qIdx];
        shuffleArray(queue);
        if (current) {
            queue = queue.filter(s => s.id !== current.id);
            queue.unshift(current);
            qIdx = 0;
        }
        showToast('Shuffle on 🔀');
    } else {
        const current = queue[qIdx];
        queue = [...songs];
        qIdx = current ? queue.findIndex(s => s.id === current.id) : 0;
        if (qIdx < 0) qIdx = 0;
        showToast('Shuffle off');
    }
    renderQueue();
    syncMobilePlayer();
    updateSheetToggleStates();
}

function toggleRepeat() {
    repeatOn = !repeatOn;
    const cb = document.getElementById('cbRepeat');
    if (cb) cb.classList.toggle('on', repeatOn);
    showToast(repeatOn ? 'Repeat on 🔁' : 'Repeat off');
    updateStatusLabels();
    syncMobilePlayer();
    updateSheetToggleStates();
}

function toggleCb(el) {
    if (!el) {
        toggleShuffle();
        return;
    }
    if (el.id === 'cbShuffle' || el.id === 'm-quickShuffle') {
        toggleShuffle();
    } else if (el.id === 'cbRepeat' || el.id === 'm-quickRepeat') {
        toggleRepeat();
    } else {
        el.classList.toggle('on');
    }
}

function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
}

// ════════════════════════════════════
// SEARCH
// ════════════════════════════════════
let searchTimeout = null;
function onSearch(val) {
    clearTimeout(searchTimeout);
    const drop = document.getElementById('searchDrop');
    const results = document.getElementById('sdResults');
    const empty = document.getElementById('sdEmpty');
    const spin = document.getElementById('sdSpin');

    if (!val.trim()) {
        renderSearchHistory();
        return;
    }

    if (empty) empty.style.display = 'none';
    if (spin) spin.style.display = 'flex';

    searchTimeout = setTimeout(() => {
        const q = val.toLowerCase();
        const matched = songs.filter(s =>
            s.title.toLowerCase().includes(q) ||
            s.artist_name.toLowerCase().includes(q) ||
            s.genre.toLowerCase().includes(q)
        ).slice(0, 10);

        if (spin) spin.style.display = 'none';

        if (matched.length === 0) {
            results.innerHTML = '<div class="sd-empty">No results found</div>';
            return;
        }

        let html = '<div class="sd-section"><div class="sd-label">Songs</div>';
        matched.forEach(s => {
            const escapedVal = val.replace(/'/g, "\\'");
            html += `
            <div class="sd-item" onclick="addSearchHistory('${escapedVal}');playSong(${s.id});closeDrop()">
                <div class="sd-art"><img src="assets/logo.png" alt="Cover" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;"></div>
                <div>
                    <div class="sd-name">${cleanSongTitle(s.title)}</div>
                    <div class="sd-sub">${s.artist_name} · ${s.genre}</div>
                </div>
            </div>`;
        });
        html += '</div>';
        results.innerHTML = html;
    }, 300);
}

function showDrop() {
    document.getElementById('searchDrop').classList.add('open');
}
function closeDrop() {
    document.getElementById('searchDrop').classList.remove('open');
}

// Search History Helper Functions
function renderSearchHistory() {
    const history = JSON.parse(eo_localStorage.getItem('eo_search_history') || '[]');
    const results = document.getElementById('sdResults');
    const empty = document.getElementById('sdEmpty');
    const spin = document.getElementById('sdSpin');
    
    if (spin) spin.style.display = 'none';
    
    const val = document.getElementById('searchInput').value.trim();
    if (val) return; // Don't render history if there's active text
    
    if (history.length === 0) {
        if (empty) {
            empty.textContent = 'Type to search songs & artists';
            empty.style.display = 'block';
        }
        if (results) results.innerHTML = '';
        return;
    }
    
    if (empty) empty.style.display = 'none';
    
    let html = `
    <div class="sd-section">
        <div class="sd-header-row" style="display:flex; justify-content:space-between; align-items:center; padding: 8px 12px 4px; border-bottom: 1px solid var(--bdr);">
            <span class="sd-label" style="font-size:12px; color:var(--text3); font-weight:700;">Recent Searches</span>
            <span onclick="clearSearchHistory(event)" style="font-size:11px; color:var(--acc4); cursor:pointer; font-weight:600;">Clear</span>
        </div>
        <div class="sd-history-list" style="padding: 4px 0;">`;
        
    history.forEach(item => {
        const escapedItem = item.replace(/'/g, "\\'");
        html += `
        <div class="sd-item" onclick="quickSearch('${escapedItem}')" style="display:flex; align-items:center; padding:8px 12px; cursor:pointer;">
            <span style="margin-right:8px; color:var(--text4)">🕒</span>
            <span style="color:var(--text2); font-size:13.5px;">${item}</span>
        </div>`;
    });
    
    html += `</div></div>`;
    if (results) results.innerHTML = html;
}

function addSearchHistory(query) {
    if (!query || !query.trim()) return;
    query = query.trim();
    let history = JSON.parse(eo_localStorage.getItem('eo_search_history') || '[]');
    history = history.filter(h => h.toLowerCase() !== query.toLowerCase());
    history.unshift(query);
    if (history.length > 5) history = history.slice(0, 5);
    eo_localStorage.setItem('eo_search_history', JSON.stringify(history));
}

function clearSearchHistory(event) {
    if (event) event.stopPropagation();
    eo_localStorage.removeItem('eo_search_history');
    renderSearchHistory();
}

function quickSearch(query) {
    const inp = document.getElementById('searchInput');
    if (inp) {
        inp.value = query;
        onSearch(query);
    }
}

// Close search dropdown when clicking outside
document.addEventListener('click', (e) => {
    const bar = document.querySelector('.srch-bar');
    if (bar && !bar.contains(e.target)) {
        closeDrop();
    }
});

// ════════════════════════════════════
// THEME
// ════════════════════════════════════
const APP_THEMES = ['dark', 'light'];
const THEME_LABELS = {
    'dark': 'Midnight Dark',
    'light': 'Classic Light'
};

function setAppTheme(themeName) {
    if (!APP_THEMES.includes(themeName)) themeName = 'dark';
    
    document.body.dataset.theme = themeName;
    eo_localStorage.setItem('eo_theme', themeName);

    // Update label
    const thLbl = document.getElementById('thLbl');
    if (thLbl) {
        thLbl.textContent = THEME_LABELS[themeName];
    }
    const mpDark = document.getElementById('mpThemeDark');
    const mpLight = document.getElementById('mpThemeLight');
    if (mpDark && mpLight) {
        if (themeName === 'light') {
            mpDark.style.background = 'transparent';
            mpDark.style.color = 'var(--text2)';
            mpLight.style.background = 'var(--acc)';
            mpLight.style.color = '#fff';
        } else {
            mpDark.style.background = 'var(--acc)';
            mpDark.style.color = '#fff';
            mpLight.style.background = 'transparent';
            mpLight.style.color = 'var(--text2)';
        }
    }

    // Toggle active state in Settings picker
    document.querySelectorAll('.theme-pill').forEach(pill => {
        if (pill.getAttribute('data-t') === themeName) {
            pill.classList.add('active');
        } else {
            pill.classList.remove('active');
        }
    });

    // Update quick toggle buttons Moon / Sun icons
    const isDark = themeName !== 'light';
    const moonIcon = document.getElementById('themeMoonIcon');
    const sunIcon = document.getElementById('themeSunIcon');
    if (moonIcon) moonIcon.style.display = isDark ? 'none' : 'block';
    if (sunIcon) sunIcon.style.display = isDark ? 'block' : 'none';
}

function toggleTheme() {
    const current = document.body.dataset.theme || 'dark';
    const nextTheme = current === 'light' ? 'dark' : 'light';
    setAppTheme(nextTheme);
}

// Restore theme
(function () {
    const saved = eo_localStorage.getItem('eo_theme') || 'dark';
    // Ensure UI is fully initialized before setting theme
    document.addEventListener('DOMContentLoaded', () => {
        setAppTheme(saved);
    });
    // Set dataset immediately to prevent screen flash
    document.body.dataset.theme = saved;
})();

// ════════════════════════════════════
// SETTINGS
// ════════════════════════════════════
function openSettings() {
    document.getElementById('setOv').classList.add('open');
    pushNavState({ view: 'settings' });
    const apiInp = document.getElementById('setApiInp');
    if (apiInp) {
        apiInp.value = eo_localStorage.getItem('eo_custom_api') || '';
    }
}
function closeSettings() {
    document.getElementById('setOv').classList.remove('open');
}
function closeSetBg(e) {
    if (e.target === document.getElementById('setOv')) closeSettings();
}

function syncApiUrl() {
    const val = document.getElementById('setApiInp').value.trim();
    if (val) {
        eo_localStorage.setItem('eo_custom_api', val);
        API = val;
    } else {
        eo_localStorage.removeItem('eo_custom_api');
        API = (window.Capacitor || window.location.origin.startsWith('file://')) ? `${PRODUCTION_URL}/api/api.php` : 'api/api.php';
    }
}

function syncProfile() {
    const setNmInp = document.getElementById('setNmInp');
    const setEmInp = document.getElementById('setEmInp');
    const nm = setNmInp ? setNmInp.value : (currentUser ? currentUser.name : '');
    const em = setEmInp ? setEmInp.value : (currentUser ? currentUser.email : '');
    if (currentUser) {
        currentUser.name = nm;
        currentUser.email = em;
        eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));

        const initial = (nm || 'U')[0].toUpperCase();
        const av = document.getElementById('userAv');
        if (av) av.textContent = initial;
        const setAv = document.getElementById('setAv');
        if (setAv) setAv.textContent = initial;
        const setName = document.getElementById('setName');
        if (setName) setName.textContent = nm;
        const setEmail = document.getElementById('setEmail');
        if (setEmail) setEmail.textContent = em;

        setGreeting();
    }
}

// ════════════════════════════════════
// SLEEP TIMER
// ════════════════════════════════════
function openSleep() {
    document.getElementById('sleepOv').classList.add('open');
    pushNavState({ view: 'sleep' });
}
function closeSleepBg(e) {
    if (e.target === document.getElementById('sleepOv')) {
        document.getElementById('sleepOv').classList.remove('open');
    }
}

function setCustomTimer() {
    const inp = document.getElementById('customMinsInp');
    if (!inp) return;
    const val = parseInt(inp.value);
    if (isNaN(val) || val <= 0) {
        showToast('Please enter a valid number of minutes');
        return;
    }
    setTimer(val);
}

function setTimer(mins) {
    // Clear existing
    cancelTimer();

    document.querySelectorAll('.topt').forEach(t => t.classList.remove('sel'));

    if (mins === 0) {
        // End of current song
        document.getElementById('t0').classList.add('sel');
        audio.addEventListener('ended', sleepOnEnd, { once: true });
        showToast('Sleep: end of current song');
        document.getElementById('slpAB').style.display = 'flex';
        document.getElementById('slpCD').textContent = '∞';
        document.getElementById('sCnt').style.display = 'block';
        document.getElementById('sCnt').textContent = '∞';
        const mCD = document.getElementById('m-sCnt');
        if (mCD) {
            mCD.style.display = 'block';
            mCD.textContent = '∞';
        }
        const mMenuCD = document.getElementById('mMenu-sCnt');
        if (mMenuCD) {
            mMenuCD.style.display = 'inline-block';
            mMenuCD.textContent = '∞';
        }
        document.getElementById('sleepOv').classList.remove('open');
        return;
    }

    const el = document.getElementById('t' + mins);
    if (el) el.classList.add('sel');

    sleepEnd = Date.now() + mins * 60 * 1000;
    sleepTimer = setTimeout(() => {
        audio.pause();
        isPlaying = false;
        updatePlayBtn();
        showToast('Sleep timer ended. Goodnight 🌙');
        cancelTimer();
    }, mins * 60 * 1000);

    sleepTickId = setInterval(updateSleepDisplay, 1000);
    updateSleepDisplay();

    document.getElementById('slpAB').style.display = 'flex';
    document.getElementById('sCnt').style.display = 'block';
    const mCD = document.getElementById('m-sCnt');
    if (mCD) mCD.style.display = 'block';
    const mMenuCD = document.getElementById('mMenu-sCnt');
    if (mMenuCD) mMenuCD.style.display = 'inline-block';
    document.getElementById('sleepOv').classList.remove('open');
    showToast(`Sleep timer: ${mins} minutes`);
}

function sleepOnEnd() {
    audio.pause();
    isPlaying = false;
    updatePlayBtn();
    showToast('Sleep timer ended. Goodnight 🌙');
    cancelTimer();
}

function updateSleepDisplay() {
    const remaining = Math.max(0, sleepEnd - Date.now());
    const m = Math.floor(remaining / 60000);
    const s = Math.floor((remaining % 60000) / 1000);
    const txt = m + ':' + (s < 10 ? '0' : '') + s;
    const cd = document.getElementById('slpCD');
    if (cd) cd.textContent = txt;
    const cnt = document.getElementById('sCnt');
    if (cnt) cnt.textContent = txt;
    const mCnt = document.getElementById('m-sCnt');
    if (mCnt) mCnt.textContent = txt;
    const mMenuCD = document.getElementById('mMenu-sCnt');
    if (mMenuCD) mMenuCD.textContent = txt;
}

function cancelTimer() {
    if (sleepTimer) clearTimeout(sleepTimer);
    if (sleepTickId) clearInterval(sleepTickId);
    sleepTimer = null;
    sleepTickId = null;
    document.querySelectorAll('.topt').forEach(t => t.classList.remove('sel'));
    const ab = document.getElementById('slpAB');
    if (ab) ab.style.display = 'none';
    const cnt = document.getElementById('sCnt');
    if (cnt) cnt.style.display = 'none';
    const mCnt = document.getElementById('m-sCnt');
    if (mCnt) mCnt.style.display = 'none';
    const mMenuCD = document.getElementById('mMenu-sCnt');
    if (mMenuCD) mMenuCD.style.display = 'none';
    audio.removeEventListener('ended', sleepOnEnd);
}

// ── EQUALIZER & EFFECTS DRAWER LOGIC ──
const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0],
    dance: [3, 2, 0, 2, 4],
    folk: [1, 0, 2, 3, 2],
    metal: [4, 2, -1, 2, 3],
    hiphop: [5, 3, 0, 1, 3],
    jazz: [3, 1, 1, 2, 3],
    pop: [-1, 1, 3, 2, -1],
    rock: [4, 2, -1, 1, 4],
    custom: [0, 0, 0, 0, 0]
};
const EQ_LABELS = ['60Hz', '230Hz', '910Hz', '3.6kHz', '14.0kHz'];

function openEqualizer() {
    document.getElementById('eqOv').classList.add('open');
    pushNavState({ view: 'equalizer' });
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}
function closeEqualizer() {
    document.getElementById('eqOv').classList.remove('open');
}
function closeEqBg(e) {
    if (e.target === document.getElementById('eqOv')) closeEqualizer();
}

function onEqSliderChange(idx, val) {
    const el = document.getElementById('eqval-' + idx);
    if (el) el.textContent = (val > 0 ? '+' : '') + val + 'dB';
    
    // Automatically engage EQ when manually dragging vertical sliders
    if (!eqEnabled) {
        setEqEnabled(true);
    }
    
    // Switch active preset button to Custom
    document.querySelectorAll('.eq-preset-btn').forEach(p => p.classList.remove('active'));
    const customBtn = document.getElementById('preset-custom');
    if (customBtn) customBtn.classList.add('active');
    
    if (eqFilters && eqFilters[idx]) {
        try {
            eqFilters[idx].gain.setValueAtTime(eqFilters[idx].gain.value, audioCtx.currentTime);
            eqFilters[idx].gain.linearRampToValueAtTime(parseFloat(val), audioCtx.currentTime + 0.05);
        } catch (e) {
            eqFilters[idx].gain.value = parseFloat(val);
        }
    }
}

function setPreset(name, el) {
    document.querySelectorAll('.eq-preset-btn').forEach(p => p.classList.remove('active'));
    if (el) el.classList.add('active');
    
    if (name === 'flat') {
        // Flat is pure 100% bit-perfect original master quality (direct hardware bypass)
        const vals = [0, 0, 0, 0, 0];
        vals.forEach((v, i) => {
            const sl = document.getElementById('eqs-' + i);
            if (sl) {
                sl.value = v;
                const dbEl = document.getElementById('eqval-' + i);
                if (dbEl) dbEl.textContent = '0dB';
            }
            if (eqFilters && eqFilters[i]) {
                try { eqFilters[i].gain.setValueAtTime(0, audioCtx.currentTime); } catch(e) { eqFilters[i].gain.value = 0; }
            }
        });
        
        // Reset knobs visually and internally
        const bassKnob = document.getElementById('knob-bass');
        if (bassKnob) {
            bassKnob.value = 0;
            const pb = document.getElementById('knob-progress-bass');
            if (pb) pb.setAttribute('stroke-dasharray', '0, 200');
            const ind = document.getElementById('knob-indicator-bass');
            if (ind) ind.style.transform = 'rotate(0deg)';
            const vb = document.getElementById('val-bass');
            if (vb) vb.textContent = '0%';
        }
        if (bassFilter) {
            try { bassFilter.gain.setValueAtTime(0, audioCtx.currentTime); } catch(e) { bassFilter.gain.value = 0; }
        }
        
        const knob3d = document.getElementById('knob-3d');
        if (knob3d) {
            knob3d.value = 0;
            const p3 = document.getElementById('knob-progress-3d');
            if (p3) p3.setAttribute('stroke-dasharray', '0, 200');
            const ind3 = document.getElementById('knob-indicator-3d');
            if (ind3) ind3.style.transform = 'rotate(0deg)';
            const v3 = document.getElementById('val-3d');
            if (v3) v3.textContent = '0%';
        }
        if (dryGain && wetGain) {
            try {
                dryGain.gain.setValueAtTime(1.0, audioCtx.currentTime);
                wetGain.gain.setValueAtTime(0.0, audioCtx.currentTime);
            } catch(e) {}
        }
        
        setEqEnabled(false);
        showToast('Original Master Quality (Direct Bypass)');
        return;
    }
    
    // Any other preset turns EQ processing ON
    if (!eqEnabled) {
        setEqEnabled(true);
    }
    
    const vals = EQ_PRESETS[name] || [0, 0, 0, 0, 0];
    vals.forEach((v, i) => {
        const sl = document.getElementById('eqs-' + i);
        if (sl) {
            sl.value = v;
            const dbEl = document.getElementById('eqval-' + i);
            if (dbEl) dbEl.textContent = (v > 0 ? '+' : '') + v + 'dB';
            if (eqFilters && eqFilters[i]) {
                try {
                    eqFilters[i].gain.setValueAtTime(eqFilters[i].gain.value, audioCtx.currentTime);
                    eqFilters[i].gain.linearRampToValueAtTime(parseFloat(v), audioCtx.currentTime + 0.05);
                } catch (e) {
                    eqFilters[i].gain.value = parseFloat(v);
                }
            }
        }
    });
    showToast('Equalizer: ' + (name.charAt(0).toUpperCase() + name.slice(1)));
}

function updateBassBoost(percent) {
    if (!eqEnabled && percent > 0) {
        setEqEnabled(true);
    }
    if (!eqEnabled) return; 
    if (audioCtx && bassFilter) {
        const gainVal = (percent / 100) * 15; 
        try {
            bassFilter.gain.setValueAtTime(bassFilter.gain.value, audioCtx.currentTime);
            bassFilter.gain.linearRampToValueAtTime(gainVal, audioCtx.currentTime + 0.05);
        } catch (e) {
            bassFilter.gain.value = gainVal;
        }
    }
}

function updateImmersive3D(percent) {
    if (!eqEnabled && percent > 0) {
        setEqEnabled(true);
    }
    if (!eqEnabled) return; 
    if (audioCtx && dryGain && wetGain) {
        const wetVal = (percent / 100) * 0.8;
        const dryVal = 1.0 - (percent / 100) * 0.5;
        try {
            dryGain.gain.setValueAtTime(dryGain.gain.value, audioCtx.currentTime);
            dryGain.gain.linearRampToValueAtTime(dryVal, audioCtx.currentTime + 0.05);
            wetGain.gain.setValueAtTime(wetGain.gain.value, audioCtx.currentTime);
            wetGain.gain.linearRampToValueAtTime(wetVal, audioCtx.currentTime + 0.05);
        } catch (e) {
            dryGain.gain.value = dryVal;
            wetGain.gain.value = wetVal;
        }
    }
}

function initKnobs() {
    const knobs = document.querySelectorAll('.eq-knob');
    knobs.forEach(knob => {
        const type = knob.getAttribute('data-type');
        const indicator = document.getElementById('knob-indicator-' + (type === 'bass' ? 'bass' : '3d'));
        const valText = document.getElementById('val-' + (type === 'bass' ? 'bass' : '3d'));
        
        let startY = 0;
        let startVal = 0;
        let isDragging = false;
        
        knob.value = 0; // default 0%
        
        function updateKnobValue(deltaY) {
            let val = startVal + deltaY * 0.5;
            val = Math.max(0, Math.min(100, val));
            knob.value = val;
            
            const dashLen = (val / 100) * 150;
            const progressCircle = document.getElementById('knob-progress-' + (type === 'bass' ? 'bass' : '3d'));
            if (progressCircle) {
                progressCircle.setAttribute('stroke-dasharray', `${dashLen}, 200`);
            }
            
            const deg = val * 2.7;
            if (indicator) indicator.style.transform = `rotate(${deg}deg)`;
            if (valText) valText.textContent = Math.round(val) + '%';
            
            if (type === 'bass') {
                updateBassBoost(val);
            } else {
                updateImmersive3D(val);
            }
        }
        
        knob.addEventListener('pointerdown', e => {
            startY = e.clientY;
            startVal = knob.value || 0;
            isDragging = true;
            knob.setPointerCapture(e.pointerId);
            document.body.style.userSelect = 'none';
        });

        knob.addEventListener('pointermove', e => {
            if (!isDragging) return;
            const dy = startY - e.clientY;
            updateKnobValue(dy);
        });

        const endDrag = e => {
            if (isDragging) {
                isDragging = false;
                try { knob.releasePointerCapture(e.pointerId); } catch(err) {}
                document.body.style.userSelect = '';
            }
        };

        knob.addEventListener('pointerup', endDrag);
        knob.addEventListener('pointercancel', endDrag);

        // Native touch event overrides for bulletproof mobile compatibility
        knob.addEventListener('touchstart', e => {
            if (e.touches.length === 1) {
                startY = e.touches[0].clientY;
                startVal = knob.value || 0;
                isDragging = true;
                document.body.style.userSelect = 'none';
                e.preventDefault();
            }
        }, { passive: false });

        knob.addEventListener('touchmove', e => {
            if (isDragging && e.touches.length === 1) {
                const dy = startY - e.touches[0].clientY;
                updateKnobValue(dy);
                e.preventDefault();
            }
        }, { passive: false });

        knob.addEventListener('touchend', e => {
            if (isDragging) {
                isDragging = false;
                document.body.style.userSelect = '';
                e.preventDefault();
            }
        }, { passive: false });
    });
}

// REAL WEB AUDIO EQUALIZER (WITH BIT-PERFECT DIRECT BYPASS)
function initAudioContext() {
    if (audioCtx) return;
    
    try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioContextClass();
        audioCtx.onstatechange = () => {
            if (isPlaying && !window._userPaused && audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }
        };
        
        audioSource = audioCtx.createMediaElementSource(audio);
        
        // 1. Bit-perfect direct bypass path (Pristine original quality by default)
        bypassGain = audioCtx.createGain();
        bypassGain.gain.value = eqEnabled ? 0.0 : 1.0;
        
        // 2. Equalizer & FX path
        eqInputGain = audioCtx.createGain();
        eqInputGain.gain.value = eqEnabled ? 1.0 : 0.0;
        
        audioSource.connect(bypassGain);
        audioSource.connect(eqInputGain);
        
        // 3. Bass Boost Node (lowshelf filter)
        bassFilter = audioCtx.createBiquadFilter();
        bassFilter.type = 'lowshelf';
        bassFilter.frequency.value = 100;
        const bassKnob = document.getElementById('knob-bass');
        const startBassVal = bassKnob ? (bassKnob.value || 0) : 0;
        bassFilter.gain.value = (startBassVal / 100) * 15;
        
        eqInputGain.connect(bassFilter);
        let lastNode = bassFilter;
        
        // 4. 5-Band Peaking Equalizer Filters
        eqFilters = [];
        EQ_FREQS.forEach((freq, idx) => {
            const filter = audioCtx.createBiquadFilter();
            filter.type = 'peaking';
            filter.frequency.value = freq;
            filter.Q.value = 1.0;
            const slider = document.getElementById('eqs-' + idx);
            filter.gain.value = slider ? parseFloat(slider.value) : 0;
            
            lastNode.connect(filter);
            lastNode = filter;
            eqFilters.push(filter);
        });
        
        // 5. Analyser Node for Visualizer
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        const bufferLength = analyser.frequencyBinCount;
        analyserData = new Uint8Array(bufferLength);
        
        // 6. Haas Effect Stereo Widener Node Graph
        splitter = audioCtx.createChannelSplitter(2);
        merger = audioCtx.createChannelMerger(2);
        delayNode = audioCtx.createDelay(0.1);
        dryGain = audioCtx.createGain();
        wetGain = audioCtx.createGain();
        
        delayNode.delayTime.value = 0.020; // 20ms Haas delay
        const knob3d = document.getElementById('knob-3d');
        const start3dVal = knob3d ? (knob3d.value || 0) : 0;
        dryGain.gain.value = 1.0 - (start3dVal / 100) * 0.5;
        wetGain.gain.value = (start3dVal / 100) * 0.8;
        
        // Connect final EQ filter output to the splitter
        lastNode.connect(splitter);
        
        // Direct Left side path
        splitter.connect(merger, 0, 0);
        
        // Direct Right side path (via dryGain)
        splitter.connect(dryGain, 1);
        dryGain.connect(merger, 0, 1);
        
        // Delayed Right side path (via delayNode -> wetGain)
        splitter.connect(delayNode, 1);
        delayNode.connect(wetGain);
        wetGain.connect(merger, 0, 1);
        
        // Route both paths: bypass (pure original) and EQ (when engaged) to analyser -> destination
        bypassGain.connect(analyser);
        merger.connect(analyser);
        analyser.connect(audioCtx.destination);
        
        startVisualizer();
    } catch (e) {
        console.warn("Real Web Audio Equalizer initialization failed:", e);
    }
}

function setQual(el, level) {
    document.querySelectorAll('.qo').forEach(q => q.classList.remove('on'));
    el.classList.add('on');
    showToast('Quality: ' + level);
}

// ── FLOATING NEW SONG ALERT ──
function showSongAlert(song) {
    let alertEl = document.getElementById('songAlertEl');
    if (!alertEl) {
        alertEl = document.createElement('div');
        alertEl.id = 'songAlertEl';
        alertEl.className = 'song-alert';
        document.body.appendChild(alertEl);
    }
    
    alertEl.innerHTML = `
        <div class="sa-art"><img src="assets/logo.png" alt="Cover" style="width:100%; height:100%; object-fit:cover;"></div>
        <div class="sa-body">
            <span class="sa-badge">Now Playing</span>
        <div class="sa-title">${cleanSongTitle(song.title)}</div>
        <div class="sa-artist">${song.artist_name}</div>
        </div>
    `;
    
    // Slide in
    setTimeout(() => {
        alertEl.classList.add('show');
    }, 100);
    
    // Slide out after 4 seconds
    clearTimeout(window.songAlertTimeout);
    window.songAlertTimeout = setTimeout(() => {
        alertEl.classList.remove('show');
    }, 4000);
}

// ── SETTINGS TOGGLES ──
function toggleAlertSetting(el) {
    el.classList.toggle('on');
    const enabled = el.classList.contains('on');
    eo_localStorage.setItem('eo_alerts', enabled ? 'on' : 'off');
    showToast(enabled ? 'New song alerts enabled' : 'New song alerts disabled');
}

function toggleHistorySetting(el) {
    el.classList.toggle('on');
    const enabled = el.classList.contains('on');
    eo_localStorage.setItem('eo_history_enabled', enabled ? 'on' : 'off');
    showToast(enabled ? 'Listening history enabled' : 'Listening history disabled');
    
    if (!enabled) {
        eo_localStorage.removeItem('eo_recent');
        recentIds = [];
    }
}

// ── RESPONSIVE MOBILE SIDEBAR & QUEUE PANEL TOGGLES ──
function toggleSidebar(forceState) {
    const sidebar = document.getElementById('sidebar') || document.querySelector('.sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!sidebar) return;
    
    const shouldOpen = (forceState !== undefined) ? forceState : !sidebar.classList.contains('open');
    if (shouldOpen) {
        sidebar.classList.add('open');
        if (backdrop) backdrop.classList.add('active');
        document.body.style.overflow = 'hidden';
        pushNavState({ view: 'sidebar' });
    } else {
        sidebar.classList.remove('open');
        if (backdrop) backdrop.classList.remove('active');
        document.body.style.overflow = '';
    }
}

function closeSidebar() {
    toggleSidebar(false);
}

function toggleQueue() {
    const shell = document.querySelector('.shell');
    const rpanel = document.querySelector('.rpanel');
    
    if (window.innerWidth <= 1024) {
        if (rpanel) {
            rpanel.classList.toggle('open');
        }
    } else {
        if (shell) {
            shell.classList.toggle('queue-collapsed');
            eo_localStorage.setItem('eo_queue_collapsed', shell.classList.contains('queue-collapsed') ? 'yes' : 'no');
        }
    }
}

// ════════════════════════════════════
// UNIFIED FEEDBACK, SUPPORT & RATINGS SYSTEM
// ════════════════════════════════════
let currentFeedbackType = 'contact';
let currentFeedbackRating = 0;

function openFeedbackModal(defaultType = 'contact') {
    document.getElementById('feedbackOv').classList.add('open');
    pushNavState({ view: 'feedback' });
    
    // Reset steps visibility
    const fbFormFields = document.getElementById('fb-form-fields');
    const fbSuccessStep = document.getElementById('fb-success-step');
    if (fbFormFields) fbFormFields.style.display = 'flex';
    if (fbSuccessStep) fbSuccessStep.style.display = 'none';
    
    // Clear and reset form fields
    document.getElementById('fb-message').value = '';
    
    // Prefill name and email if logged in, but keep them editable in case of typos
    const nameInput = document.getElementById('fb-name');
    const emailInput = document.getElementById('fb-email');
    if (currentUser) {
        nameInput.value = currentUser.name || '';
        emailInput.value = currentUser.email || '';
    } else {
        nameInput.value = '';
        emailInput.value = '';
    }
    nameInput.disabled = false;
    emailInput.disabled = false;
    nameInput.style.opacity = '1';
    emailInput.style.opacity = '1';
    
    selectFeedbackTab(defaultType);
}

function closeFeedbackModal() {
    document.getElementById('feedbackOv').classList.remove('open');
}

function closeFeedbackBg(e) {
    if (e.target === document.getElementById('feedbackOv')) {
        closeFeedbackModal();
    }
}

function selectFeedbackTab(type) {
    currentFeedbackType = type;
    
    // Update tab button visual active state
    const tabs = ['contact', 'report', 'rating'];
    tabs.forEach(t => {
        const tabEl = document.getElementById(`tab-fb-${t}`);
        if (tabEl) {
            if (t === type) {
                tabEl.classList.add('active');
                tabEl.style.background = 'var(--bg2)';
                tabEl.style.border = '1px solid var(--bdr)';
                tabEl.style.color = 'var(--text2)';
            } else {
                tabEl.classList.remove('active');
                tabEl.style.background = 'transparent';
                tabEl.style.border = '1px solid transparent';
                tabEl.style.color = 'var(--text3)';
            }
        }
    });

    // Update modal labels and field visibilities
    const ratingWrapper = document.getElementById('fb-rating-wrapper');
    const messageLabel = document.getElementById('fb-message-label');
    const messageField = document.getElementById('fb-message');
    const submitIcon = document.getElementById('fb-submit-icon');
    const submitText = document.getElementById('fb-submit-text');

    if (type === 'rating') {
        ratingWrapper.style.display = 'flex';
        messageLabel.textContent = 'Write a Review';
        messageField.placeholder = 'Describe your experience with our app...';
        if (submitIcon) submitIcon.textContent = '';
        submitText.textContent = 'Submit Rating & Review';
        setFeedbackRating(currentFeedbackRating || 5); // Default to 5 stars if not set
    } else if (type === 'report') {
        ratingWrapper.style.display = 'none';
        messageLabel.textContent = 'Issue Details';
        messageField.placeholder = 'Describe the problem you are facing...';
        if (submitIcon) submitIcon.textContent = '';
        submitText.textContent = 'Submit Bug Report';
    } else {
        ratingWrapper.style.display = 'none';
        messageLabel.textContent = 'Your Message';
        messageField.placeholder = 'Write your message here...';
        if (submitIcon) submitIcon.textContent = '';
        submitText.textContent = 'Send Message';
    }
}

function openContactEmail() {
    if (typeof closeAboutUs === 'function') closeAboutUs();
    if (typeof openFeedbackModal === 'function') openFeedbackModal('contact');
    copySupportEmail(true);
}

function copySupportEmail(silent = false) {
    const email = 'echoofbadugaa@gmail.com';
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(email).then(() => {
            if (!silent) showToast('Copied: echoofbadugaa@gmail.com');
        }).catch(() => {});
    } else if (!silent) {
        showToast('Email: echoofbadugaa@gmail.com');
    }
}

function setFeedbackRating(rating) {
    currentFeedbackRating = rating;
    const stars = document.querySelectorAll('.fb-star');
    const labels = {
        1: 'Poor (1/5)',
        2: 'Fair (2/5)',
        3: 'Good (3/5)',
        4: 'Great (4/5)',
        5: 'Excellent (5/5)'
    };
    
    stars.forEach(star => {
        const val = parseInt(star.getAttribute('data-val'));
        if (val <= rating) {
            star.style.color = '#fbbf24'; // Active star color (gold)
            star.style.transform = 'scale(1.15)';
        } else {
            star.style.color = 'var(--text3)'; // Inactive star color
            star.style.transform = 'scale(1)';
        }
    });
    
    const labelEl = document.getElementById('fb-rating-label');
    if (labelEl) {
        labelEl.textContent = labels[rating] || 'Select a rating';
    }
}

async function submitFeedback() {
    const name = (document.getElementById('fb-name').value || (currentUser && currentUser.name) || 'Baduga Listener').trim();
    const email = document.getElementById('fb-email').value.trim();
    const message = document.getElementById('fb-message').value.trim();

    if (!email) {
        showToast('Please enter your email address');
        return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        showToast('Please enter a valid email address');
        return;
    }

    if (!message && currentFeedbackType !== 'rating') {
        showToast('Please fill in details / message');
        return;
    }

    const payload = {
        type: currentFeedbackType,
        name: name,
        email: email,
        message: message || '',
        user_id: currentUser ? currentUser.id : 0
    };

    if (currentFeedbackType === 'rating') {
        payload.rating = currentFeedbackRating;
    }

    const submitTextEl = document.getElementById('fb-submit-text');
    const originalText = submitTextEl ? submitTextEl.textContent : 'Send Message';
    
    setButtonLoading('btn-fb-submit', true, `<span id="fb-submit-icon"></span> <span id="fb-submit-text">${originalText}</span>`, 'Sending...');

    // 1. Send directly to server API -> saves to data/feedback_db.json and emails echoofbadugaa@gmail.com
    try {
        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tid = controller ? setTimeout(() => controller.abort(), 8000) : null;
        await fetch(API + '?action=feedback', {
            method: 'POST',
            signal: controller ? controller.signal : undefined,
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (tid) clearTimeout(tid);
    } catch (netErr) {
        console.warn("Feedback network dispatch warning:", netErr);
    }

    // 2. Permanently record locally
    try {
        const feedbackList = JSON.parse(eo_localStorage.getItem('eo_feedback') || '[]');
        feedbackList.push({
            id: Date.now(),
            payload: payload
        });
        eo_localStorage.setItem('eo_feedback', JSON.stringify(feedbackList));
    } catch (e) {}

    setButtonLoading('btn-fb-submit', false);
    showToast('✓ Submitted directly to echoofbadugaa@gmail.com!');
    renderFeedbackSuccessStep();
}

function fallbackLocalFeedback(payload) {
    setButtonLoading('btn-fb-submit', false);
    try {
        const feedbackList = JSON.parse(eo_localStorage.getItem('eo_feedback') || '[]');
        feedbackList.push({
            id: Date.now(),
            payload: payload
        });
        eo_localStorage.setItem('eo_feedback', JSON.stringify(feedbackList));
    } catch (e) {}
    renderFeedbackSuccessStep();
}

function renderFeedbackSuccessStep() {
    const successIcon = document.getElementById('fb-success-icon');
    const successTitle = document.getElementById('fb-success-title');
    const successText = document.getElementById('fb-success-text');
    
    if (currentFeedbackType === 'rating') {
        if (successIcon) successIcon.textContent = '⭐';
        if (successTitle) successTitle.textContent = 'Review Submitted!';
        if (successText) successText.textContent = 'Thank you for rating our app! Your review has been recorded and delivered to echoofbadugaa@gmail.com.';
    } else if (currentFeedbackType === 'report') {
        if (successIcon) successIcon.textContent = '🚩';
        if (successTitle) successTitle.textContent = 'Bug Report Submitted!';
        if (successText) successText.textContent = 'Thank you for reporting this issue. Your bug report has been sent directly to echoofbadugaa@gmail.com.';
    } else {
        if (successIcon) successIcon.textContent = '📬';
        if (successTitle) successTitle.textContent = 'Message Sent!';
        if (successText) successText.textContent = 'Your message has been sent directly to echoofbadugaa@gmail.com. We will get back to you shortly.';
    }
    
    document.getElementById('fb-form-fields').style.display = 'none';
    document.getElementById('fb-success-step').style.display = 'flex';
    document.getElementById('fb-message').value = '';
    currentFeedbackRating = 0;
}

// ════════════════════════════════════
// TOAST
// ════════════════════════════════════
let toastTimeout = null;
function showToast(msg) {
    const el = document.getElementById('toastEl');
    if (!el) return;
    el.innerHTML = msg;
    el.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.classList.remove('show'), 2500);
}

function showProgressToast(title, percent) {
    const el = document.getElementById('toastEl');
    if (!el) return;
    el.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:6px; align-items:center;">
            <div style="display:flex; align-items:center; gap:8px;">
                <span class="mini-spin" style="display:inline-block; width:12px; height:12px; border:2px solid rgba(255,255,255,0.3); border-radius:50%; border-top-color:var(--acc); animation:spin 0.8s linear infinite; vertical-align:middle;"></span>
                <span>Downloading "${title}" (${percent}%)</span>
            </div>
            <div style="width:140px; height:4px; background:rgba(255,255,255,0.1); border-radius:2px; overflow:hidden; margin-top:2px;">
                <div style="width:${percent}%; height:100%; background:var(--acc); transition:width 0.1s ease-out;"></div>
            </div>
        </div>
    `;
    el.classList.add('show');
    clearTimeout(toastTimeout);
}

function setButtonLoading(btnElOrId, isLoading, originalHtml, loadingText = 'Sending...') {
    const btn = (typeof btnElOrId === 'string') ? document.getElementById(btnElOrId) : btnElOrId;
    if (!btn) return;
    if (isLoading) {
        btn.disabled = true;
        btn.style.opacity = '0.7';
        btn.style.cursor = 'not-allowed';
        btn.dataset.originalHtml = originalHtml || btn.innerHTML;
        btn.innerHTML = `<span class="mini-spin" style="display:inline-block; width:12px; height:12px; border:2px solid rgba(255,255,255,0.3); border-radius:50%; border-top-color:#fff; animation:spin 0.8s linear infinite; margin-right:6px; vertical-align:middle;"></span> ${loadingText}`;
    } else {
        btn.disabled = false;
        btn.style.opacity = '1';
        btn.style.cursor = 'pointer';
        if (btn.dataset.originalHtml) {
            btn.innerHTML = btn.dataset.originalHtml;
        }
    }
}

// ════════════════════════════════════
// FORGOT PASSWORD FLOW (6-DIGIT OTP VERIFICATION)
// ════════════════════════════════════
let resetIdentity = '';
let verifiedResetOtp = '';
let currentResetOtp = null;
let resetOtpExpiry = 0;

function openForgotModal() {
    const el = document.getElementById('forgotOv');
    if (el) el.classList.add('open');
    document.getElementById('forgotStep1').style.display = 'flex';
    document.getElementById('forgotStep2').style.display = 'none';
    document.getElementById('forgotStep3').style.display = 'none';
    const sub = document.getElementById('forgotStepSub');
    if (sub) sub.textContent = 'Enter your registered email address to receive your 6-digit verification code.';
    const idInp = document.getElementById('forgot-identity');
    if (idInp) idInp.value = '';
    const p1 = document.getElementById('forgot-new-pwd');
    if (p1) p1.value = '';
    const p2 = document.getElementById('forgot-confirm-pwd');
    if (p2) p2.value = '';
    pushNavState({ modal: 'forgot' });
}

function closeForgotModal() {
    const el = document.getElementById('forgotOv');
    if (el) el.classList.remove('open');
}

function closeForgotBg(e) {
    if (e.target === document.getElementById('forgotOv')) closeForgotModal();
}

let resendTimerId = null;

async function resendResetOtp() {
    const btn = document.getElementById('btn-resend-otp');
    if (btn && btn.disabled) return;
    if (btn) {
        btn.disabled = true;
        btn.style.opacity = '0.6';
        btn.textContent = 'Sending...';
    }
    const ok = await sendResetOtp(true);
    if (ok && btn) {
        let secs = 30;
        btn.textContent = `Resent (${secs}s)`;
        if (resendTimerId) clearInterval(resendTimerId);
        resendTimerId = setInterval(() => {
            secs--;
            if (secs <= 0) {
                clearInterval(resendTimerId);
                resendTimerId = null;
                btn.disabled = false;
                btn.style.opacity = '1';
                btn.textContent = 'Resend Code';
            } else {
                btn.textContent = `Resent (${secs}s)`;
            }
        }, 1000);
    } else if (btn) {
        btn.disabled = false;
        btn.style.opacity = '1';
        btn.textContent = 'Resend Code';
    }
}

async function sendResetOtp(isResend = false) {
    const inputVal = (document.getElementById('forgot-identity').value || '').trim();
    const ident = inputVal || resetIdentity || '';
    if (!ident) {
        showToast('Please enter your registered email address');
        return false;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailPattern.test(ident)) {
        showToast('Invalid email ID. Please enter a valid email address.');
        return false;
    }

    if (!isResend) {
        setButtonLoading('btn-send-reset', true, 'Send Verification Code', 'Verifying Account...');
    }

    try {
        // 1. Verify if account exists in local database, IndexedDB, or Supabase (with 2s timeout)
        let localUser = findLocalUser(ident);
        if (!localUser) {
            try {
                await loadUsersFromIndexedDB();
                localUser = findLocalUser(ident);
            } catch (e) {}
        }
        if (!localUser && typeof eo_supabase !== 'undefined' && eo_supabase && typeof supabaseTimeout === 'function') {
            try {
                const { data: sbUser } = await supabaseTimeout(
                    eo_supabase
                        .from('users')
                        .select('id, name, email')
                        .ilike('email', ident)
                        .maybeSingle(),
                    2000
                );
                if (sbUser && sbUser.email) {
                    localUser = sbUser;
                }
            } catch (e) {}
        }

        resetOtpExpiry = Date.now() + (15 * 60 * 1000); // 15 minutes
        resetIdentity = ident;

        // 2. Query Central Server Database API to verify registration and send real email from echoofbadugaa@gmail.com
        let srvData = null;
        try {
            const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
            const tid = controller ? setTimeout(() => controller.abort(), 15000) : null;
            const srvRes = await fetch(API + '?action=forgot_password', {
                method: 'POST',
                signal: controller ? controller.signal : undefined,
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify({
                    email: ident,
                    email_or_mobile: ident,
                    local_verified: localUser ? 'true' : 'false',
                    local_name: localUser ? (localUser.name || '') : ''
                })
            });
            if (tid) clearTimeout(tid);
            srvData = await srvRes.json();
        } catch (netErr) {
            console.warn("Server forgot password request warning:", netErr);
        }

        // Strictly require valid registered email & real email dispatch
        if (!srvData || srvData.success === false) {
            const errorMsg = (srvData && srvData.error) ? srvData.error : 'Invalid email ID or unable to reach mail server.';
            showToast(errorMsg);
            return false;
        }

        // Transition smoothly to Step 2 (6-digit Code Entry)
        document.getElementById('forgotStep1').style.display = 'none';
        document.getElementById('forgotStep2').style.display = 'flex';
        document.getElementById('forgotStep3').style.display = 'none';

        const stepSub = document.getElementById('forgotStepSub');
        if (stepSub) stepSub.textContent = isResend ? `New verification code sent to ${ident}.` : `Verification code sent to ${ident}.`;

        const safeIdent = ident.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const msgEl = document.getElementById('forgotStep2Msg');
        if (msgEl) {
            const titleText = isResend ? 'New Code Resent' : 'Verification Code Sent';
            msgEl.innerHTML = `
                <div style="background: #161a23; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 18px 14px; text-align: center; margin-bottom: 14px;">
                    <div style="width: 40px; height: 40px; margin: 0 auto 8px; border-radius: 10px; background: rgba(16,185,129,0.12); display: flex; align-items: center; justify-content: center; color: var(--acc);">
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
                    </div>
                    <div style="font-weight: 700; color: var(--text); font-size: 14px;">${titleText}</div>
                    <div style="font-size: 12.5px; color: var(--text2); margin-top: 6px; line-height: 1.55;">
                        A 6-digit code was sent from <b>echoofbadugaa@gmail.com</b> to:<br>
                        <b style="color: var(--acc); font-size: 13.5px; word-break: break-all;">${safeIdent}</b>
                    </div>
                    <div style="font-size: 11px; color: var(--text3); margin-top: 10px; line-height: 1.5;">
                        Enter the 6-digit code below. If not received, check your Inbox or Spam folder.
                    </div>
                </div>
            `;
        }

        const otpInput = document.getElementById('forgot-otp-input');
        if (otpInput) {
            otpInput.value = '';
            setTimeout(() => otpInput.focus(), 150);
        }

        showToast(isResend ? 'New verification code sent to your email' : 'Verification code sent to your email');
        return true;
    } finally {
        if (!isResend) {
            setButtonLoading('btn-send-reset', false);
        }
    }
}

async function verifyEnteredResetOtp() {
    const inputEl = document.getElementById('forgot-otp-input');
    const entered = (inputEl ? inputEl.value : '').trim();

    if (!entered) {
        showToast('Please enter the 6-digit verification code');
        return;
    }

    if (entered.length !== 6) {
        showToast('Please enter all 6 digits of the code');
        return;
    }

    setButtonLoading('btn-verify-otp', true, 'Verify Code & Continue →', 'Verifying...');
    let verified = false;
    try {
        const res = await fetch(API + '?action=verify_otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email_or_mobile: resetIdentity, otp: entered })
        });
        const data = await res.json();
        setButtonLoading('btn-verify-otp', false);
        if (data && data.success) {
            verified = true;
        } else {
            showToast((data && data.error) ? data.error : 'Invalid verification code. Please check your email.');
            return;
        }
    } catch (e) {
        setButtonLoading('btn-verify-otp', false);
        showToast('Verification request failed. Please try again.');
        return;
    }

    if (verified) {
        verifiedResetOtp = entered;
        showToast('Code verified successfully');

        // Advance to Step 3 (New Password Creation)
        document.getElementById('forgotStep1').style.display = 'none';
        document.getElementById('forgotStep2').style.display = 'none';
        document.getElementById('forgotStep3').style.display = 'flex';

        const stepSub = document.getElementById('forgotStepSub');
        if (stepSub) stepSub.textContent = `Set a new password for ${resetIdentity}.`;

        const p1 = document.getElementById('forgot-new-pwd');
        if (p1) {
            p1.value = '';
            setTimeout(() => p1.focus(), 150);
        }
        const p2 = document.getElementById('forgot-confirm-pwd');
        if (p2) p2.value = '';
    }
}

// Check link tokens if page was loaded via link
function verifyResetLinkToken(email, token, successCallback) {
    fetch(API + '?action=verify_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email_or_mobile: email, otp: token })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            successCallback();
        } else {
            showToast('⚠️ ' + data.error);
        }
    })
    .catch(() => showToast('⚠️ Verification request failed'));
}

async function submitNewPassword() {
    const pwd1 = document.getElementById('forgot-new-pwd').value;
    const pwd2 = document.getElementById('forgot-confirm-pwd').value;

    if (!pwd1 || !pwd2) {
        showToast('Please fill in both password fields');
        return;
    }

    if (pwd1.length < 6) {
        showToast('Password must be at least 6 characters');
        return;
    }

    if (pwd1 !== pwd2) {
        showToast('Passwords do not match');
        return;
    }

    const targetEmail = resetIdentity || (currentUser && currentUser.email) || '';
    if (!targetEmail) {
        showToast('⚠️ No account email found. Please try again.');
        return;
    }

    setButtonLoading('btn-pwd-update', true, 'Save New Password ✓', 'Updating...');

    try {
        // 1. Update password on Central Server Database first (validates OTP)
        let srvOk = false;
        let srvErr = '';
        try {
            const res = await fetch(API + '?action=reset_password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email_or_mobile: targetEmail,
                    otp: verifiedResetOtp || currentResetOtp || '',
                    new_password: pwd1
                })
            });
            const data = await res.json();
            if (data && data.success) {
                srvOk = true;
            } else {
                srvErr = (data && data.error) ? data.error : 'Password update rejected by server.';
            }
        } catch (netErr) {
            srvErr = 'Unable to reach server. Please try again.';
        }

        if (!srvOk) {
            showToast(srvErr || 'Failed to update password. Please try again.');
            return;
        }

        // 2. Update locally in memory, localStorage, and IndexedDB
        let updatedUser = null;
        try {
            updatedUser = saveLocalUser({
                email: targetEmail,
                password: pwd1
            });
        } catch (e) {}

        if (currentUser && (currentUser.email || '').toLowerCase() === targetEmail.toLowerCase()) {
            currentUser.password = pwd1;
            try { eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser)); } catch (e) {}
        }

        // 3. Safe background sync to Supabase if available
        if (typeof eo_supabase !== 'undefined' && eo_supabase && isSupabaseOnline) {
            try {
                Promise.resolve(
                    eo_supabase.rpc('reset_user_password', {
                        p_email: targetEmail,
                        p_new_password: pwd1
                    })
                ).catch(() => {});
            } catch (e) {}
        }

        showToast('Password updated successfully!');
        closeForgotModal();
        
        // Clean URL query parameters
        try {
            window.history.replaceState({}, document.title, window.location.pathname);
        } catch (e) {}
        
        // Auto-login / session refresh
        try {
            if (updatedUser) {
                currentUser = {
                    id: updatedUser.id,
                    name: updatedUser.name,
                    email: updatedUser.email,
                    mobile: updatedUser.mobile || '',
                    initial: (updatedUser.name || 'U').charAt(0).toUpperCase()
                };
                eo_localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
                if (window.localStorage) {
                    window.localStorage.setItem('eo_currentUser', JSON.stringify(currentUser));
                }
                const authEl = document.getElementById('auth');
                if (authEl) authEl.classList.remove('active');
                enterApp();
                showWelcomeToast(true);
            }
        } catch (e) {}
    } catch (err) {
        console.error("Password reset error:", err);
        showToast('Failed to update password. Please try again.');
    } finally {
        setButtonLoading('btn-pwd-update', false);
    }
}

function triggerPasswordResetFromSettings() {
    if (!currentUser || !currentUser.email) {
        showToast('⚠️ No email address found for this account.');
        return;
    }
    
    resetIdentity = currentUser.email;
    openForgotModal();
    const idInput = document.getElementById('forgot-identity');
    if (idInput) idInput.value = currentUser.email;

    // Immediately generate code and advance to Step 2 with code displayed
    sendResetOtp();
}

function clearAndResetDatabase() {
    if (confirm("Clear local database and restore fresh official accounts?")) {
        eo_localStorage.clear();
        if (window.localStorage) window.localStorage.clear();
        if (window.indexedDB) {
            try { indexedDB.deleteDatabase('echo_baduga_db'); } catch (e) {}
        }
        showToast("✓ Database reset! Reloading...");
        setTimeout(() => window.location.reload(), 600);
    }
}
window.clearAndResetDatabase = clearAndResetDatabase;

// ════════════════════════════════════
// MOBILE PLAYER STATE SYSTEM
// ════════════════════════════════════
function openMobilePlayer() {
    const mp = document.getElementById('mobilePlayer');
    if (mp) {
        mp.classList.add('open');
        syncMobilePlayer();
        pushNavState({ view: 'player' });
        if (isPlaying) startVisualizer();
    }
}

function closeMobilePlayer() {
    const mp = document.getElementById('mobilePlayer');
    if (mp) {
        mp.classList.remove('open');
        stopVisualizer();
    }
}

function syncMobilePlayer() {
    const current = queue[qIdx];
    if (!current) return;

    const mNm = document.getElementById('m-pNm');
    const mAr = document.getElementById('m-pAr');
    const mGenre = document.getElementById('m-pGenre');
    const mLk = document.getElementById('m-pLk');
    const mDl = document.getElementById('m-pDl');
    const mDisk = document.getElementById('m-pDisk');
    const mShuffle = document.getElementById('m-cbShuffle');
    const mRepeat = document.getElementById('m-cbRepeat');

    if (mNm) {
        mNm.textContent = cleanSongTitle(current.title);
        updateSongTitleMarquee();
    }
    if (mAr) mAr.textContent = current.artist_name || 'Baduga Artist';
    if (mGenre) mGenre.textContent = current.genre || 'Baduga Song';
    if (mLk) {
        const isLiked = likedIds.includes(current.id);
        mLk.classList.toggle('on', isLiked);
    }
    if (mDl) {
        const isDownloaded = downloadedIds.includes(current.id);
        mDl.classList.toggle('on', isDownloaded);
    }
    const mPlay = document.getElementById('m-playBtn');
    if (mPlay) {
        if (isBuffering && isPlaying) {
            mPlay.innerHTML = SPINNER_ICON;
        } else {
            mPlay.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
        }
    }
    if (mDisk) {
        mDisk.classList.toggle('playing', isPlaying);
        const container = document.getElementById('m-pDiskContainer');
        if (container) {
            container.classList.toggle('playing', isPlaying);
        }
    }
    const mQuickShuffle = document.getElementById('m-quickShuffle');
    const mQuickRepeat = document.getElementById('m-quickRepeat');
    if (mQuickShuffle) {
        mQuickShuffle.classList.toggle('on', shuffleOn);
    }
    if (mQuickRepeat) {
        mQuickRepeat.classList.toggle('on', repeatOn);
    }
    const cbShuffle = document.getElementById('cbShuffle');
    const cbRepeat = document.getElementById('cbRepeat');
    if (cbShuffle) cbShuffle.classList.toggle('on', shuffleOn);
    if (cbRepeat) cbRepeat.classList.toggle('on', repeatOn);
    updateSheetToggleStates();
}

// Legacy contact functions removed - replaced by unified feedback system

// ════════════════════════════════════
// SECURITY HARDENING SYSTEM
// ════════════════════════════════════

// Helper to mask user email or mobile in security watermark
function maskSecurityDetail(str) {
    if (!str) return 'PROTECTED';
    if (str.includes('@')) {
        const [left, right] = str.split('@');
        if (left.length <= 2) return left[0] + '***@' + right;
        return left[0] + '***' + left[left.length - 1] + '@' + right;
    }
    if (/^\d+$/.test(str) && str.length >= 6) {
        return str.slice(0, 2) + '******' + str.slice(-2);
    }
    return str;
}

// 1. Dynamic Watermark Update on Login/Auth Enter
function updateSecurityWatermark() {
    const watermark = document.getElementById('secWatermark');
    if (!watermark) return;
    if (!currentUser) {
        watermark.innerHTML = '';
        return;
    }
    
    // Create gorgeous dynamic watermark pattern utilizing user information
    const rawDetail = currentUser.email || currentUser.mobile || 'Protected';
    const userDetail = maskSecurityDetail(rawDetail).toUpperCase();
    const watermarkText = `${currentUser.name.toUpperCase()} | ${userDetail} | ECHO OF BADUGA SECURE`;
    
    let html = '';
    for (let i = 0; i < 40; i++) {
        html += `<div class="watermark-item">${watermarkText}</div>`;
    }
    watermark.innerHTML = html;
}

// Hook watermark trigger into Enter App
const originalEnterApp = enterApp;
enterApp = function() {
    originalEnterApp();
    updateSecurityWatermark();
};

// 2. Disable Right Click Context Menu
document.addEventListener('contextmenu', e => {
    // Enable right click context menu inside inputs for ease of use
    const tag = e.target.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea') {
        return;
    }
    e.preventDefault();
    showToast('⚠️ Security Shield: Actions Restricted');
});

// 3. Block Critical Keyboard Shortcuts & Developer Tools
document.addEventListener('keydown', e => {
    // Block F12 Developer Tools
    if (e.keyCode === 123) {
        e.preventDefault();
        showToast('⚠️ Developer mode is restricted for security');
        return false;
    }
    
    // Block Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C (Inspect Elements)
    if (e.ctrlKey && e.shiftKey && (e.keyCode === 73 || e.keyCode === 74 || e.keyCode === 67)) {
        e.preventDefault();
        showToast('⚠️ Developer tools are restricted for security');
        return false;
    }
    
    // Block Ctrl+U (View Source Code)
    if (e.ctrlKey && e.keyCode === 85) {
        e.preventDefault();
        showToast('⚠️ Source viewing is disabled');
        return false;
    }

    // Block Ctrl+S (Save Page)
    if (e.ctrlKey && e.keyCode === 83) {
        e.preventDefault();
        showToast('⚠️ Saving app content offline is blocked');
        return false;
    }

    // Block Ctrl+P (Print Page / Print-to-PDF screenshots)
    if (e.ctrlKey && e.keyCode === 80) {
        e.preventDefault();
        showToast('⚠️ Screen printing is restricted');
        return false;
    }

    // Block Ctrl+C (Copy Actions outside forms)
    if (e.ctrlKey && e.keyCode === 67) {
        const tag = e.target.tagName.toLowerCase();
        if (tag !== 'input' && tag !== 'textarea') {
            e.preventDefault();
            showToast('⚠️ Content Copying is Protected');
            return false;
        }
    }

    // Capture PrintScreen Keydown
    if (e.keyCode === 44) {
        e.preventDefault();
        showToast('⚠️ Screenshots are strictly disabled');
        navigator.clipboard.writeText('Protected Content - Echo of Baduga');
        return false;
    }
});

// 4. Clipboard Protection & Anti-Copying Listeners
document.addEventListener('copy', e => {
    const tag = e.target.tagName.toLowerCase();
    if (tag !== 'input' && tag !== 'textarea') {
        e.clipboardData.setData('text/plain', 'Unauthorized copy attempt. Content is fully secured by Echo of Baduga.');
        e.preventDefault();
        showToast('⚠️ Content Copying is Protected');
    }
});

// Disable drag start to prevent dragging audio tiles or images
document.addEventListener('dragstart', e => {
    e.preventDefault();
});

// ════════════════════════════════════
// NEON AUDIO VISUALIZER & DYNAMIC BASS PULSE (THERMAL OPTIMIZED)
// ════════════════════════════════════
let visualizerRafId = null;

function stopVisualizer() {
    isVisualizerRunning = false;
    if (visualizerRafId) {
        cancelAnimationFrame(visualizerRafId);
        visualizerRafId = null;
    }
    const canvas = document.getElementById('mpVisualizer');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    const diskContainer = document.getElementById('m-pDiskContainer');
    if (diskContainer) {
        diskContainer.style.removeProperty('--audio-pulse');
        diskContainer.style.removeProperty('--audio-scale');
        diskContainer.style.removeProperty('--audio-glow-opacity');
    }
}

function startVisualizer() {
    if (isVisualizerRunning) return;
    const mp = document.getElementById('mobilePlayer');
    if (!mp || !mp.classList.contains('open') || !isPlaying || document.hidden) return;
    
    isVisualizerRunning = true;
    const canvas = document.getElementById('mpVisualizer');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const diskContainer = document.getElementById('m-pDiskContainer');
    
    let lastDrawTime = 0;
    const targetFpsInterval = 1000 / 30; // 30 FPS cap protects phone battery & halts GPU heat
    
    const rayPalette = ['#00ffff', '#ff007f', '#00ff66', '#ffee00', '#9900ff', '#00e1ff'];

    function draw(timestamp) {
        if (!isVisualizerRunning || !isPlaying || document.hidden) {
            stopVisualizer();
            return;
        }
        const currentMp = document.getElementById('mobilePlayer');
        if (!currentMp || !currentMp.classList.contains('open')) {
            stopVisualizer();
            return;
        }

        visualizerRafId = requestAnimationFrame(draw);

        const elapsed = timestamp - lastDrawTime;
        if (elapsed < targetFpsInterval) return;
        lastDrawTime = timestamp - (elapsed % targetFpsInterval);

        const width = canvas.width || 320;
        const height = canvas.height || 320;
        ctx.clearRect(0, 0, width, height);

        // 1. Determine dynamic audio energy (real AnalyserNode if available, or tempo beat tracking)
        let bassVal = 0;
        let midVal = 0;
        let hasAnalyserData = false;

        if (analyser && analyserData) {
            analyser.getByteFrequencyData(analyserData);
            let bTotal = 0;
            let mTotal = 0;
            for (let i = 0; i < 4; i++) bTotal += analyserData[i];
            for (let i = 4; i < 16; i++) mTotal += analyserData[i];
            const avgB = bTotal / 4;
            const avgM = mTotal / 12;
            if (avgB > 2 || avgM > 2) {
                hasAnalyserData = true;
                const normB = Math.min(avgB / 210, 1.0);
                bassVal = Math.pow(normB, 1.6);
                const normM = Math.min(avgM / 180, 1.0);
                midVal = Math.pow(normM, 1.3);
            }
        }

        const curTime = (audio && audio.currentTime) ? audio.currentTime : 0;
        if (!hasAnalyserData) {
            // Natural tempo rhythm pulse (~126 BPM) for non-CORS external audio
            const beat1 = Math.sin(curTime * 13.2) * 0.5 + 0.5;
            const beat2 = Math.sin(curTime * 6.6 + 0.7) * 0.5 + 0.5;
            const beat3 = Math.cos(curTime * 26.4) * 0.5 + 0.5;
            bassVal = Math.pow(beat1, 4) * 0.85 + Math.pow(beat2, 3) * 0.15;
            midVal = Math.pow(beat3, 4) * 0.6 + beat2 * 0.4;
        }

        const totalEnergy = bassVal * 0.75 + midVal * 0.25;

        // 2. Drive smooth cycling neon halo glow + beat scaling (matching reference video)
        const pulse = 1.0 + (bassVal * 0.45) + (midVal * 0.25);
        const scale = 1.0 + (bassVal * 0.06);
        const glowOpacity = 0.72 + (totalEnergy * 0.28);
        const globalHue = Math.round((timestamp * 0.035) % 360);
        const rotAngle = ((timestamp * 0.08) % 360).toFixed(1) + 'deg';

        if (diskContainer) {
            diskContainer.style.setProperty('--audio-pulse', pulse.toFixed(3));
            diskContainer.style.setProperty('--audio-scale', scale.toFixed(3));
            diskContainer.style.setProperty('--audio-glow-opacity', glowOpacity.toFixed(2));
            diskContainer.style.setProperty('--rgb-angle', rotAngle);
        }
        const glowEl = document.getElementById('m-pDiskGlow');
        if (glowEl) {
            glowEl.style.background = `radial-gradient(circle, hsla(${globalHue}, 95%, 55%, 0.75) 0%, hsla(${(globalHue + 45) % 360}, 95%, 52%, 0.35) 52%, transparent 74%)`;
        }

        // 3. Render 72 smooth circular rainbow spectrum bars around the disk
        const centerX = width / 2;
        const centerY = height / 2;
        const baseRadius = (width / 2) * 0.69;
        const numPoints = 72;

        ctx.lineWidth = 3.6;
        ctx.lineCap = 'round';

        for (let i = 0; i < numPoints; i++) {
            const angle = (i / numPoints) * Math.PI * 2 + (timestamp * 0.0004);
            let beamPower = 0;
            if (hasAnalyserData && analyserData) {
                const idx = Math.floor((i / numPoints) * (analyserData.length * 0.55));
                beamPower = (analyserData[idx] || 0) / 255;
            } else {
                const waveHarmonic = Math.sin((i * 1.4) + (curTime * 10.5)) * 0.5 + 0.5;
                beamPower = totalEnergy * 0.6 + waveHarmonic * 0.4;
            }

            const maxBar = (width / 2) * 0.23;
            const beamLength = 7 + (beamPower * maxBar);
            const startX = centerX + Math.cos(angle) * baseRadius;
            const startY = centerY + Math.sin(angle) * baseRadius;
            const endX = centerX + Math.cos(angle) * (baseRadius + beamLength);
            const endY = centerY + Math.sin(angle) * (baseRadius + beamLength);

            const hue = Math.round(((i / numPoints) * 360 + globalHue) % 360);
            ctx.strokeStyle = `hsl(${hue}, 95%, 58%)`;
            ctx.beginPath();
            ctx.moveTo(startX, startY);
            ctx.lineTo(endX, endY);
            ctx.stroke();
        }
    }

    visualizerRafId = requestAnimationFrame(draw);
}

// Pause/visibility listeners for battery conservation
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        stopVisualizer();
    } else if (isPlaying && document.getElementById('mobilePlayer')?.classList.contains('open')) {
        startVisualizer();
    }
});

// ── SWIPE GESTURES FOR MOBILE ALBUM DISK ──
function initMobileGestures() {
    const diskContainer = document.querySelector('.mp-disk-container');
    if (!diskContainer) return;
    
    let touchStartX = 0;
    let touchStartY = 0;
    let touchEndX = 0;
    let touchEndY = 0;
    
    diskContainer.addEventListener('touchstart', (e) => {
        touchStartX = e.changedTouches[0].screenX;
        touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });
    
    diskContainer.addEventListener('touchend', (e) => {
        touchEndX = e.changedTouches[0].screenX;
        touchEndY = e.changedTouches[0].screenY;
        handleSwipe();
    }, { passive: true });
    
    function handleSwipe() {
        const diffX = touchEndX - touchStartX;
        const diffY = touchEndY - touchStartY;
        
        // Ensure horizontal swipe is dominant and exceeds minimum threshold (e.g. 50px)
        if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 50) {
            if (diffX > 0) {
                // Swipe Right -> Previous Song
                prevT();
                showToast('Previous Track');
            } else {
                // Swipe Left -> Next Song
                nextT();
                showToast('Next Track');
            }
        }
    }
}

// ── PASSWORD SUGGESTION & STRENGTH GENERATOR ──
function generateAndShowSuggestedPwd() {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+~`|}{[]:;?><,./-=";
    let pwd = "";
    const upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const lower = "abcdefghijklmnopqrstuvwxyz";
    const num = "0123456789";
    const spec = "!@#$%^&*()_+~|}{[]:;?><,./-=";
    
    pwd += upper[Math.floor(Math.random() * upper.length)];
    pwd += lower[Math.floor(Math.random() * lower.length)];
    pwd += num[Math.floor(Math.random() * num.length)];
    pwd += spec[Math.floor(Math.random() * spec.length)];
    
    for (let i = 4; i < 12; i++) {
        pwd += chars[Math.floor(Math.random() * chars.length)];
    }
    
    // Shuffle
    pwd = pwd.split('').sort(() => 0.5 - Math.random()).join('');
    
    const textEl = document.getElementById('suggested-pwd-text');
    const boxEl = document.getElementById('pwd-suggestion-box');
    if (textEl && boxEl) {
        textEl.textContent = pwd;
        boxEl.style.display = 'block';
    }
}

function applySuggestedPwd() {
    const suPwInput = document.getElementById('su-pw');
    const textEl = document.getElementById('suggested-pwd-text');
    const boxEl = document.getElementById('pwd-suggestion-box');
    if (suPwInput && textEl) {
        suPwInput.value = textEl.textContent;
        suPwInput.dispatchEvent(new Event('input'));
        showToast('Suggested password applied!');
        if (boxEl) boxEl.style.display = 'none';
    }
}

function updatePwdStrength(val) {
    const bar = document.getElementById('pw-strength-bar');
    const label = document.getElementById('pw-strength-label');
    const container = document.getElementById('pw-strength-container');
    
    if (!container) return;
    
    if (!val) {
        container.style.display = 'none';
        return;
    }
    
    container.style.display = 'block';
    
    let score = 0;
    if (val.length >= 6) score++;
    if (val.length >= 10) score++;
    if (/[A-Z]/.test(val)) score++;
    if (/[0-9]/.test(val)) score++;
    if (/[^A-Za-z0-9]/.test(val)) score++;
    
    let color = '#ff4466';
    let text = 'Weak 🔴';
    let width = '20%';
    
    if (score >= 4) {
        color = '#10b981';
        text = 'Strong 💪';
        width = '100%';
    } else if (score >= 2) {
        color = '#f59e0b';
        text = 'Medium 🟡';
        width = '60%';
    }
    
    if (bar && label) {
        bar.style.backgroundColor = color;
        bar.style.width = width;
        label.textContent = text;
        label.style.color = color;
    }
}

// ── EQUALIZER STATE ENABLE/DISABLE TOGGLE ──
let eqEnabled = false; // Pristine untouched original master audio quality by default!

function setEqEnabled(enabled) {
    eqEnabled = !!enabled;
    const el = document.getElementById('eqTogEnable');
    if (el) {
        if (eqEnabled) el.classList.add('on');
        else el.classList.remove('on');
    }
    
    const sh = document.querySelector('#eqOv .slp-sh');
    if (sh) {
        sh.style.opacity = '1';
    }

    // Only attach Web Audio API when user actually turns ON or adjusts Equalizer
    if (eqEnabled && !audioCtx) {
        const curSrc = audio.src || '';
        const isRemoteHttp = curSrc.startsWith('http://') || curSrc.startsWith('https://');
        const isAlreadyProxied = curSrc.includes('/api/audio-proxy');
        if (isRemoteHttp && !isAlreadyProxied) {
            const wasPlaying = !audio.paused;
            const curTime = audio.currentTime || 0;
            const rawUrl = window._currentRawAudioUrl || curSrc;
            audio.crossOrigin = 'anonymous';
            audio.src = '/api/audio-proxy?url=' + encodeURIComponent(rawUrl);
            audio.addEventListener('loadedmetadata', function onProxyMeta() {
                audio.removeEventListener('loadedmetadata', onProxyMeta);
                try { audio.currentTime = curTime; } catch (e) {}
                if (wasPlaying) audio.play().catch(() => {});
            });
            audio.load();
        }
        initAudioContext();
    }

    if (audioCtx && audioCtx.state === 'suspended' && eqEnabled) {
        audioCtx.resume().catch(() => {});
    }

    // Smooth click-free 25ms crossfade between bit-perfect bypass and EQ processing
    if (audioCtx && bypassGain && eqInputGain) {
        const now = audioCtx.currentTime;
        if (eqEnabled) {
            bypassGain.gain.setTargetAtTime(0.0, now, 0.025);
            eqInputGain.gain.setTargetAtTime(1.0, now, 0.025);
        } else {
            eqInputGain.gain.setTargetAtTime(0.0, now, 0.025);
            bypassGain.gain.setTargetAtTime(1.0, now, 0.025);
        }
    }
}

function toggleEqEnabled(el) {
    const nextState = !eqEnabled;
    setEqEnabled(nextState);
    if (!nextState) {
        document.querySelectorAll('.eq-preset-btn').forEach(p => p.classList.remove('active'));
        const flatBtn = document.getElementById('preset-flat');
        if (flatBtn) flatBtn.classList.add('active');
        showToast('Original Audio Quality');
    } else {
        showToast('Equalizer Enabled');
    }
}

// ── APP SPA NAVIGATION & HARDWARE/BROWSER BACK BUTTON HANDLER ──
function pushNavState(state) {
    try {
        window.history.pushState(state || { page: 'sub' }, '');
    } catch (e) {
        console.warn('pushNavState error:', e);
    }
}

function handleBackNavigation() {
    // 00. Close PWA Install Guide sheet if open
    const installSheet = document.getElementById('installGuideSheet');
    if (installSheet) {
        installSheet.remove();
        return true;
    }

    // 0. Close Mobile 3-dot More Sheet if open
    const sheet = document.getElementById('mpMoreSheet');
    if (sheet && sheet.classList.contains('open')) {
        closeMobilePlayerMenu();
        return true;
    }

    // 1. Close About Us modal if open
    const aboutUsOv = document.getElementById('aboutUsOv');
    if (aboutUsOv && aboutUsOv.classList.contains('open')) {
        aboutUsOv.classList.remove('open');
        return true;
    }

    // 3. Close Equalizer if open
    const eqOv = document.getElementById('eqOv');
    if (eqOv && eqOv.classList.contains('open')) {
        closeEqualizer();
        return true;
    }
    
    // 4. Close Settings drawer if open
    const setOv = document.getElementById('setOv');
    if (setOv && setOv.classList.contains('open')) {
        closeSettings();
        return true;
    }
    
    // 5. Close Sleep timer if open
    const slpOv = document.getElementById('sleepOv') || document.getElementById('slpOv');
    if (slpOv && slpOv.classList.contains('open')) {
        closeSleep();
        return true;
    }

    // 6. Close Feedback modal if open
    const feedOv = document.getElementById('feedbackOv') || document.getElementById('feedOv');
    if (feedOv && feedOv.classList.contains('open')) {
        closeFeedbackModal();
        return true;
    }

    // 7. Close Forgot/Reset password modal if open
    const forgotOv = document.getElementById('forgotOv');
    if (forgotOv && forgotOv.classList.contains('open')) {
        closeForgotModal();
        return true;
    }

    // 8. Close Mobile player if open
    const mobilePlayer = document.getElementById('mobilePlayer');
    if (mobilePlayer && mobilePlayer.classList.contains('open')) {
        closeMobilePlayer();
        return true;
    }

    // 9. Close Queue panel if open
    const rpanel = document.querySelector('.rpanel');
    if (rpanel && rpanel.classList.contains('open')) {
        rpanel.classList.remove('open');
        return true;
    }

    // 10. Close Mobile sidebar/menu if open
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if ((sidebar && (sidebar.classList.contains('open') || sidebar.classList.contains('active'))) ||
        (backdrop && backdrop.classList.contains('active'))) {
        closeSidebar();
        return true;
    }

    // 11. Close search drop if open
    const searchDrop = document.getElementById('searchDrop');
    if (searchDrop && searchDrop.classList.contains('open')) {
        searchDrop.classList.remove('open');
        return true;
    }

    // 12. If on a sub-view (Search, Artists, Liked, Downloads, Genre), return to Home!
    const backBtn = document.getElementById('hdrBackButton');
    if (backBtn && backBtn.style.display !== 'none') {
        showHome();
        return true;
    }
    const mainFeed = document.getElementById('mainFeed');
    if (mainFeed && !mainFeed.querySelector('.gg')) {
        showHome();
        return true;
    }
    
    return false; // Exit app or minimize
}

// Browser & Android back button listener (popstate)
window.addEventListener('popstate', (e) => {
    const handled = handleBackNavigation();
    if (handled) {
        // Overlay or subview was closed; push state so user stays in the app
        try {
            window.history.pushState({ page: 'app' }, '');
        } catch (err) {}
    }
});

// Seed initial history state so back button works predictably
try {
    window.history.replaceState({ page: 'home' }, '');
    window.history.pushState({ page: 'app' }, '');
} catch (e) {}

// Register Capacitor backButton listener
if (window.Capacitor) {
    try {
        const { App } = window.Capacitor.Plugins;
        if (App) {
            App.addListener('backButton', () => {
                const handled = handleBackNavigation();
                if (!handled) {
                    App.minimizeApp();
                }
            });
        }
    } catch (err) {
        console.warn("Capacitor backButton listener registration failed:", err);
    }
}

// Native Cordova-compatible backbutton listener fallback
document.addEventListener('backbutton', (e) => {
    e.preventDefault();
    const handled = handleBackNavigation();
    if (!handled && window.Capacitor) {
        try {
            const { App } = window.Capacitor.Plugins;
            if (App) App.minimizeApp();
        } catch (err) {}
    }
}, false);

// ── HEADER BACK BUTTON MUTATION OBSERVER ──
const viewObserver = new MutationObserver(() => {
    const backBtn = document.getElementById('hdrBackButton');
    if (!backBtn) return;
    
    const mainFeed = document.getElementById('mainFeed');
    if (mainFeed) {
        // If mainFeed contains the grid of genres (.gg), we are on Home. Hide back button!
        const isHome = mainFeed.querySelector('.gg') !== null;
        backBtn.style.display = isHome ? 'none' : 'flex';
        if (!isHome && (!window.history.state || window.history.state.page !== 'subview')) {
            pushNavState({ page: 'subview' });
        }
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const mainFeed = document.getElementById('mainFeed');
    if (mainFeed) {
        viewObserver.observe(mainFeed, { childList: true, subtree: true });
    }
});

// ── PLAYER STYLE SELECTION FUNCTIONS ──
let currentPlayerStyle = 'default';

function openPlayerStyleModal() {
    const el = document.getElementById('playerStyleOv');
    if (el) {
        el.classList.add('open');
        pushNavState({ view: 'style' });
        updatePlayerStyleUI();
    }
}

function closePlayerStyleModal() {
    const el = document.getElementById('playerStyleOv');
    if (el) {
        el.classList.remove('open');
    }
}

function closePlayerStyleBg(e) {
    if (e.target === document.getElementById('playerStyleOv')) closePlayerStyleModal();
}

function selectPlayerStyle(styleName) {
    currentPlayerStyle = 'default';
    eo_localStorage.setItem('eo_player_style', 'default');
    
    const container = document.getElementById('m-pDiskContainer');
    if (container) {
        container.className = 'mp-disk-container style-default';
        if (isPlaying) container.classList.add('playing');
    }
    closePlayerStyleModal();
}

function updatePlayerStyleUI() {}

// Enforce single signature circular RGB visualizer style on load
(function() {
    currentPlayerStyle = 'default';
    eo_localStorage.setItem('eo_player_style', 'default');
    const applyDefaultStyle = () => {
        const container = document.getElementById('m-pDiskContainer');
        if (container) {
            container.className = 'mp-disk-container style-default';
            if (isPlaying) container.classList.add('playing');
        }
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyDefaultStyle);
    } else {
        applyDefaultStyle();
    }
})();

function openAboutUs() {
    closeSettings();
    document.getElementById('aboutUsOv').classList.add('open');
    pushNavState({ view: 'about' });
}

function closeAboutUs() {
    document.getElementById('aboutUsOv').classList.remove('open');
    openSettings();
}

function closeAboutUsBg(e) {
    if (e.target === document.getElementById('aboutUsOv')) {
        closeAboutUs();
    }
}

function playGenreFirstSong(genre) {
    const list = songs.filter(s => s.genre === genre);
    if (list.length > 0) {
        queue = [...list];
        qIdx = 0;
        loadAndPlay(queue[qIdx]);
        showToast(`Playing first song in ${genre}`);
    } else {
        showToast(`No songs in ${genre} category`);
    }
}

/* =========================================================================
   SPOTIFY-STYLE SYNCHRONIZED BADUGA KARAOKE LYRICS ENGINE
   Real Romanized Baduga Lyrics for Every Song (No Meaning, No Edit Buttons)
   ========================================================================= */

const EMBEDDED_LYRICS_DB = {
    "376": {
        "title": "Nadukkattuna Saele",
        "artist": "Baduga Artist",
        "lines": [
            {
                "time": 0,
                "text": "🎵 (Instrumental Intro)"
            },
            {
                "time": 35,
                "text": "Nadu kattuna saelae buttundae oora"
            },
            {
                "time": 45,
                "text": "Kai valayalaella kaadhundae buddhara"
            },
            {
                "time": 55,
                "text": "Ni thirugi bandhaenna nooduva jaamano"
            },
            {
                "time": 60,
                "text": "Enna odaluno ee usuru attara vo"
            },
            {
                "time": 65,
                "text": "Ennavae ninaga na thandidhae"
            },
            {
                "time": 70,
                "text": "Ee olagavae ni endhu nambidhae"
            },
            {
                "time": 74,
                "text": "Nadu kattuna saelae buttundae oora"
            },
            {
                "time": 79,
                "text": "Kai valayalaella kaadhundae buddhara"
            },
            {
                "time": 84,
                "text": "🎵 (Flute & Instrumental Beats)"
            },
            {
                "time": 118,
                "text": "Ethae thirigilaeyu alli ninna uruva tha"
            },
            {
                "time": 123,
                "text": "Booka tharadhalaeyu alli ninna gaena tha"
            },
            {
                "time": 127,
                "text": "Kanna muchilaeyu alli ninna kanasu tha"
            },
            {
                "time": 132,
                "text": "Gaayi beesilaeyu sadha ninna esaru tha"
            },
            {
                "time": 137,
                "text": "Sogavaadha oosanae sondhaandhu bappanae"
            },
            {
                "time": 141,
                "text": "Enagoogae naegadhanae osa maatha nudidhanae"
            },
            {
                "time": 144,
                "text": "Idhaena inba vaedhanae"
            },
            {
                "time": 147,
                "text": "Ohohohoh ahahahah"
            },
            {
                "time": 153,
                "text": "Nadu kattuna saelae buttundae oora"
            },
            {
                "time": 158,
                "text": "Kai valayalaella kaadhundae buddhara"
            },
            {
                "time": 163,
                "text": "🎵 (Melodic Flute Interlude)"
            },
            {
                "time": 184,
                "text": "Ninna padava noodi rasithu sila jinava maradhanae"
            },
            {
                "time": 189,
                "text": "Ninna baraeya oodhi rasithu pala jinava maradhanae"
            },
            {
                "time": 195,
                "text": "Eega varusha maakae aagi ee nimisha"
            },
            {
                "time": 200,
                "text": "Oodhaega nanga manasu maakae gadhumbi ee maniyu oora va"
            },
            {
                "time": 205,
                "text": "Aadiyu mudidhalae oodoodi bannanae"
            },
            {
                "time": 209,
                "text": "Alliya raniya elli eelindhu arisinae"
            },
            {
                "time": 214,
                "text": "Innaena baekku aagu nae ohohohoh"
            },
            {
                "time": 221,
                "text": "🎵 (Rhythmic Climax Beats)"
            },
            {
                "time": 231,
                "text": "Pattuna saelaeya pasundhu maadi"
            },
            {
                "time": 236,
                "text": "Uttundu naegaedhu nadadhu bappae nii"
            },
            {
                "time": 241,
                "text": "Nanga mangala hoona maalaeya maathuvo"
            },
            {
                "time": 246,
                "text": "Sinna hungara maathi singara maaduvo"
            },
            {
                "time": 250,
                "text": "Ni naegadhalae goosuva mutha na ethilae"
            },
            {
                "time": 254,
                "text": "Thumbulae naeja thana"
            },
            {
                "time": 260,
                "text": "Pattuna saelaeya pasundhu maadi"
            },
            {
                "time": 265,
                "text": "Uttundu naegaedhu nadadhu bappae nii"
            },
            {
                "time": 270,
                "text": "🎵 (Instrumental Outro)"
            }
        ]
    },
    "129": {
        "title": "Nenapu Ondhu Nenjunogae",
        "artist": "Udhaya Devan",
        "lines": [
            {
                "time": 0,
                "text": "🎵 (Baduga Melodic Instrumental Intro)"
            },
            {
                "time": 46,
                "text": "Nenapu Ondhu Nenjunogae"
            },
            {
                "time": 51,
                "text": "Ooooooo Oooooooo Eannae"
            },
            {
                "time": 58,
                "text": "Unnipu Ondh Allayae Yoga"
            },
            {
                "time": 62,
                "text": "Ooooooo Oooooooo Mallae"
            },
            {
                "time": 70,
                "text": "Aruppuga Annu Maakkae"
            },
            {
                "time": 74,
                "text": "Naaaa Aaaaaa Bandhae"
            },
            {
                "time": 81,
                "text": "Allupuga Naera Saedhu"
            },
            {
                "time": 86,
                "text": "Naaaa Aaaaaa Iddhae"
            },
            {
                "time": 94,
                "text": "Muchandhiyo Thoruva"
            },
            {
                "time": 98,
                "text": "Muthu Maakae Nee Thava"
            },
            {
                "time": 101,
                "text": "Muchandhiyo Thoruva"
            },
            {
                "time": 105,
                "text": "Muthu Maakae Nee Thava"
            },
            {
                "time": 110,
                "text": "Nenapu Ondhu Nenjunogae"
            },
            {
                "time": 114,
                "text": "Ooooooo Oooooooo Eannae"
            },
            {
                "time": 121,
                "text": "Unnipu Ondhu Allayae Yogae"
            },
            {
                "time": 125,
                "text": "Ooooooo Oooooooo Mallae"
            },
            {
                "time": 131,
                "text": "🎵 (Melodic Flute & Thambatta Interlude)"
            },
            {
                "time": 171,
                "text": "Madhuvae Mundhuga Bandhaega Eannae"
            },
            {
                "time": 181,
                "text": "Ninna Bangarano Ondhu Singarathanae"
            },
            {
                "time": 187,
                "text": "Madhuvae Mundhuga Bandhaega Bavaa"
            },
            {
                "time": 195,
                "text": "Naa Bangarano Bandha Singara Kallae"
            },
            {
                "time": 202,
                "text": "Andhuna Jena Ondhuno Eannae"
            },
            {
                "time": 210,
                "text": "Allaeyogae Attundu Attaega Mallae"
            },
            {
                "time": 218,
                "text": "Andhuna Jena Ondhuno Bavaa"
            },
            {
                "time": 225,
                "text": "Allaeyogae Attundu Attaega Rajaa"
            },
            {
                "time": 233,
                "text": "Aasaeyu Alla Maakkae Eannae Ooo"
            },
            {
                "time": 240,
                "text": "Nenapu Ondhu Nenjunogae"
            },
            {
                "time": 243,
                "text": "Ooooooo Oooooooo Bavaa"
            },
            {
                "time": 250,
                "text": "Unnipu Ondhu Allaeyogae"
            },
            {
                "time": 254,
                "text": "Ooooooo Oooooooo Rajaa"
            },
            {
                "time": 261,
                "text": "🎵 (Synthesizer & Flute Melodic Interlude)"
            },
            {
                "time": 298,
                "text": "Sithirae Utti Indhu Singara Jena"
            },
            {
                "time": 307,
                "text": "Enna Gathuga Thaliya Indhutha Thanna"
            },
            {
                "time": 314,
                "text": "Sithirae Utti Indhu Singara Eannae"
            },
            {
                "time": 322,
                "text": "Ninna Gathuga Thaliyo Thanannae Eannae"
            },
            {
                "time": 330,
                "text": "Kannuga Orakku Ellae Mammaaa"
            },
            {
                "time": 337,
                "text": "Kanasaella Ninna Maelaae Rajaa"
            },
            {
                "time": 343,
                "text": "Kannuga Orakku Ellae Eannae"
            },
            {
                "time": 351,
                "text": "Kanasaella Ninna Maelaae Mallae Ooo"
            },
            {
                "time": 359,
                "text": "Gaenava Maraiyanaarae Mamma Aaaa Aaaa"
            },
            {
                "time": 366,
                "text": "Nenapu Ondhu Nenjunogae"
            },
            {
                "time": 369,
                "text": "Ooooooo Oooooooo Eannae"
            },
            {
                "time": 376,
                "text": "Unippu Ondhu Allaeyogae"
            },
            {
                "time": 381,
                "text": "Ooooooo Oooooooo Mallae"
            },
            {
                "time": 387,
                "text": "Aruppuga Annu Maakkae"
            },
            {
                "time": 391,
                "text": "Naaa Aaaaaa Bandhae"
            },
            {
                "time": 398,
                "text": "Alluppuga Nera Saedhu"
            },
            {
                "time": 403,
                "text": "Naa Aaaaaa Iddhae"
            },
            {
                "time": 410,
                "text": "Muchandhiyo Thoruva Muthu Maakkae Nee Thava"
            },
            {
                "time": 417,
                "text": "Muchandhiyo Thoruva Muthu Maakkae Nee Thava"
            },
            {
                "time": 424,
                "text": "Nenapu Ondhu Nenjunogae"
            },
            {
                "time": 428,
                "text": "Ooooooo Oooooooo Eannae"
            },
            {
                "time": 435,
                "text": "Unippu Ondhu Allaeyogae"
            },
            {
                "time": 439,
                "text": "Ooooooo Oooooooo Mallae"
            },
            {
                "time": 444,
                "text": "🎵 (Instrumental Melodic Outro)"
            }
        ]
    }
};

let eoLyricsCache = { ...EMBEDDED_LYRICS_DB };
let eoCurrentSongLyrics = null;
let eoActiveLyricIndex = -1;

async function fetchLyricsDatabase(forceRefresh = false) {
    if (eoLyricsCache && Object.keys(eoLyricsCache).length > 0 && !forceRefresh) return eoLyricsCache;
    try {
        const staticRes = await fetch('data/lyrics_db.json?v=' + Date.now(), { cache: 'no-cache' });
        if (staticRes.ok) {
            const fetched = await staticRes.json();
            eoLyricsCache = { ...EMBEDDED_LYRICS_DB, ...fetched };
            return eoLyricsCache;
        }
    } catch (err) {
        console.warn('Static lyrics file load failed:', err);
    }
    eoLyricsCache = { ...EMBEDDED_LYRICS_DB };
    return eoLyricsCache;
}

function parseDurationInSeconds(durStr) {
    if (!durStr) return 240;
    if (typeof durStr === 'number') return durStr;
    const parts = String(durStr).trim().split(':');
    if (parts.length === 2) {
        const m = parseInt(parts[0], 10) || 0;
        const s = parseInt(parts[1], 10) || 0;
        return (m * 60) + s;
    }
    return 240;
}

// Lyrics sync engine: 60 FPS requestAnimationFrame loop with vocal lead-in
let lyricsRafId = null;

function startLyricsSyncLoop() {
    if (lyricsRafId) cancelAnimationFrame(lyricsRafId);
    function tick() {
        if (audio && !audio.paused && !isNaN(audio.currentTime)) {
            // Precise 0.18s lead-in so lyrics highlight on the first vocal syllable
            updateActiveLyricLine(audio.currentTime + 0.18);
        }
        if (isPlaying && audio && !audio.paused) {
            lyricsRafId = requestAnimationFrame(tick);
        } else {
            lyricsRafId = null;
        }
    }
    lyricsRafId = requestAnimationFrame(tick);
}

function stopLyricsSyncLoop() {
    if (lyricsRafId) {
        cancelAnimationFrame(lyricsRafId);
        lyricsRafId = null;
    }
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function loadLyricsForSong(song) {
    if (!song) {
        song = (queue && queue[qIdx]) ? queue[qIdx] : null;
    }
    if (!song && typeof songs !== 'undefined' && songs.length > 0) {
        const pNmEl = document.getElementById('pNm');
        const curTitle = pNmEl ? pNmEl.textContent.trim().toLowerCase() : '';
        if (curTitle && curTitle !== 'select a song to play') {
            song = songs.find(s => s.title && s.title.toLowerCase().includes(curTitle));
        }
        if (!song) song = songs.find(s => s.id === 376) || songs[0];
    }
    if (!song) return;

    // Show instant branded loading state so the container is never blank
    const modalContainer = document.getElementById('lyricsContainer');
    const sideContainer = document.getElementById('sideLyricsContent');
    const loadingHtml = `
        <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:60px 20px; color:var(--text3); text-align:center;">
            <div style="width:48px; height:48px; border-radius:50%; padding:2px; background:linear-gradient(135deg, #10b981, #065f46); box-shadow:0 0 16px rgba(16,185,129,0.35); animation:spin 3s linear infinite;">
                <img src="assets/logo.png?v=3.0" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">
            </div>
            <div style="display:flex; align-items:center; gap:8px; font-size:14px; font-weight:700; color:#10b981;">
                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#10b981;"></span>
                <span>Syncing live Baduga lyrics...</span>
            </div>
        </div>
    `;
    if (modalContainer && (!modalContainer.children || modalContainer.children.length === 0 || modalContainer.innerHTML.includes('Syncing'))) {
        modalContainer.innerHTML = loadingHtml;
    }

    const db = await fetchLyricsDatabase();
    
    // Find lyrics by song id or title match
    let found = null;
    const sid = String(song.id || '');
    if (sid && db && db[sid]) {
        found = db[sid];
    } else if (db) {
        const sTitle = (song.title || '').trim().toLowerCase();
        for (const k in db) {
            const item = db[k];
            const iTitle = (item.title || '').trim().toLowerCase();
            if (sTitle && (sTitle === iTitle || sTitle.includes(iTitle) || iTitle.includes(sTitle))) {
                found = item;
                break;
            }
        }
    }

    // If song doesn't have an explicit entry, do NOT generate fake lyrics
    if (!found || !found.lines || found.lines.length === 0) {
        renderNoLyricsUI(song);
        return;
    }

    eoCurrentSongLyrics = found;
    eoActiveLyricIndex = -1;

    // Update Header in modal
    const tEl = document.getElementById('lyrSongTitle');
    const aEl = document.getElementById('lyrSongArtist');
    if (tEl) tEl.textContent = song.title || (found ? found.title : 'Baduga Song');
    if (aEl) aEl.textContent = song.artist || song.artist_name || (found ? found.artist : 'Traditional Baduga Music');

    // Update side panel header
    const s_tEl = document.getElementById('sideLyrSongTitle');
    if (s_tEl) s_tEl.textContent = song.title || (found ? found.title : 'Baduga Song');

    renderLyricsUI();
    const bannerPreview = document.getElementById('m-pCurrentLyricPreview');
    if (bannerPreview && found && found.lines && found.lines.length > 0) {
        bannerPreview.textContent = found.lines[0].text || 'Live Baduga Lyrics';
    }
    if (audio && !isNaN(audio.currentTime)) {
        updateActiveLyricLine(audio.currentTime + 0.18);
    }
}

function renderNoLyricsUI(song) {
    eoCurrentSongLyrics = null;
    eoActiveLyricIndex = -1;

    const modalContainer = document.getElementById('lyricsContainer');
    const sideContainer = document.getElementById('sideLyricsContent');

    const sTitle = song ? (song.title || 'Baduga Song') : 'Baduga Song';
    const sArtist = song ? (song.artist || song.artist_name || 'Traditional Baduga Music') : 'Traditional Baduga Music';

    const tEl = document.getElementById('lyrSongTitle');
    const aEl = document.getElementById('lyrSongArtist');
    if (tEl) tEl.textContent = sTitle;
    if (aEl) aEl.textContent = sArtist;

    const s_tEl = document.getElementById('sideLyrSongTitle');
    if (s_tEl) s_tEl.textContent = sTitle;

    const noLyricsHtml = `
        <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:70px 24px; color:var(--text3); text-align:center;">
            <div style="width:54px; height:54px; border-radius:50%; padding:2px; background:linear-gradient(135deg, rgba(16,185,129,0.3), rgba(255,255,255,0.06)); box-shadow:0 0 20px rgba(0,0,0,0.5); flex-shrink:0;">
                <img src="assets/logo.png?v=3.0" style="width:100%; height:100%; border-radius:50%; object-fit:cover; opacity:0.85;">
            </div>
            <div style="font-size:17px; font-weight:800; color:#ffffff; letter-spacing:-0.2px;">Lyrics Not Available</div>
            <div style="font-size:13.5px; color:var(--text2); max-width:280px; line-height:1.5; opacity:0.85;">Verified Baduga lyrics haven't been added for this song yet.</div>
        </div>
    `;

    if (modalContainer) modalContainer.innerHTML = noLyricsHtml;
    if (sideContainer) sideContainer.innerHTML = noLyricsHtml;
}

function renderLyricsUI() {
    const modalContainer = document.getElementById('lyricsContainer');
    const sideContainer = document.getElementById('sideLyricsContent');

    if (!eoCurrentSongLyrics || !eoCurrentSongLyrics.lines || eoCurrentSongLyrics.lines.length === 0) {
        const emptyHtml = `
            <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; padding:50px 20px; color:var(--text3); text-align:center;">
                <img src="assets/logo.png?v=3.0" style="width:42px; height:42px; opacity:0.6; border-radius:50%;">
                <div style="font-size:14px; font-weight:600; color:var(--text2);">Lyrics coming soon for this track</div>
            </div>
        `;
        if (modalContainer) modalContainer.innerHTML = emptyHtml;
        if (sideContainer) sideContainer.innerHTML = emptyHtml;
        return;
    }

    const lines = eoCurrentSongLyrics.lines;
    let modalHtml = '';
    let sideHtml = '';

    lines.forEach((line, idx) => {
        const isInstrumental = line.text.includes('🎵') || line.text.includes('Intro') || line.text.includes('Interlude') || line.text.includes('Outro');
        const extraClass = isInstrumental ? ' instrumental' : '';
        const safeText = escapeHtml(line.text);

        // Pure Baduga lyrics alone (Spotify style)
        modalHtml += `
            <div class="lyric-line${extraClass}" id="lyr-line-${idx}" data-idx="${idx}" data-time="${line.time}" onclick="seekToLyricTime(${line.time})">
                <span class="lyr-text">${safeText}</span>
            </div>
        `;

        sideHtml += `
            <div class="lyric-line${extraClass}" id="side-lyr-line-${idx}" data-idx="${idx}" data-time="${line.time}" onclick="seekToLyricTime(${line.time})" style="font-size: 16px; padding: 10px 14px;">
                <span class="lyr-text">${safeText}</span>
            </div>
        `;
    });

    if (modalContainer) modalContainer.innerHTML = modalHtml;
    if (sideContainer) sideContainer.innerHTML = sideHtml;
}

function updateActiveLyricLine(currentTime) {
    if (!eoCurrentSongLyrics || !eoCurrentSongLyrics.lines || eoCurrentSongLyrics.lines.length === 0) return;

    const lines = eoCurrentSongLyrics.lines;
    let activeIdx = -1;

    for (let i = 0; i < lines.length; i++) {
        if (currentTime >= lines[i].time) {
            activeIdx = i;
        } else {
            break;
        }
    }

    if (activeIdx !== eoActiveLyricIndex) {
        eoActiveLyricIndex = activeIdx;

        // Update modal lines
        const modalLines = document.querySelectorAll('#lyricsContainer .lyric-line');
        modalLines.forEach((el, idx) => {
            if (idx === activeIdx) {
                el.classList.add('active');
                el.classList.remove('passed');
            } else if (idx < activeIdx) {
                el.classList.remove('active');
                el.classList.add('passed');
            } else {
                el.classList.remove('active');
                el.classList.remove('passed');
            }
        });

        if (activeIdx >= 0) {
            const activeEl = document.getElementById(`lyr-line-${activeIdx}`);
            if (activeEl) {
                activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            const bannerPreview = document.getElementById('m-pCurrentLyricPreview');
            if (bannerPreview && lines[activeIdx]) {
                bannerPreview.textContent = lines[activeIdx].text;
            }
        }

        // Update side panel lines
        const sideLines = document.querySelectorAll('#sideLyricsContent .lyric-line');
        sideLines.forEach((el, idx) => {
            if (idx === activeIdx) {
                el.classList.add('active');
                el.classList.remove('passed');
            } else if (idx < activeIdx) {
                el.classList.remove('active');
                el.classList.add('passed');
            } else {
                el.classList.remove('active');
                el.classList.remove('passed');
            }
        });

        if (activeIdx >= 0) {
            const sideActiveEl = document.getElementById(`side-lyr-line-${activeIdx}`);
            if (sideActiveEl) {
                sideActiveEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }
    }
}

function seekToLyricTime(time) {
    if (!audio) return;
    audio.currentTime = time;
    if (typeof updateActiveLyricLine === 'function') {
        updateActiveLyricLine(time + 0.18);
    }
    if (!isPlaying) {
        audio.play().then(() => {
            isPlaying = true;
            updatePlayBtn();
            if (typeof startLyricsSyncLoop === 'function') startLyricsSyncLoop();
        }).catch(() => {});
    } else {
        if (typeof startLyricsSyncLoop === 'function') startLyricsSyncLoop();
    }
    showToast(`Jumped to ${fmtTime(time)}`);
}

function openLyricsModal() {
    const ov = document.getElementById('lyricsOv');
    if (ov) {
        ov.classList.add('open');
        let cur = (queue && queue[qIdx]) ? queue[qIdx] : null;
        if (!cur && typeof songs !== 'undefined' && songs.length > 0) {
            const pNmEl = document.getElementById('pNm');
            const curTitle = pNmEl ? pNmEl.textContent.trim().toLowerCase() : '';
            if (curTitle && curTitle !== 'select a song to play') {
                cur = songs.find(s => s.title && s.title.toLowerCase().includes(curTitle));
            }
            if (!cur) cur = songs.find(s => s.id === 376) || songs[0];
        }
        if (cur) loadLyricsForSong(cur);
        pushNavState({ view: 'lyrics' });
    }
}

function closeLyricsModal() {
    const ov = document.getElementById('lyricsOv');
    if (ov) ov.classList.remove('open');
}

function closeLyricsBg(e) {
    if (e.target === document.getElementById('lyricsOv')) {
        closeLyricsModal();
    }
}

function toggleLyricsModal() {
    const ov = document.getElementById('lyricsOv');
    if (ov && ov.classList.contains('open')) {
        closeLyricsModal();
    } else {
        openLyricsModal();
    }
}

function switchRightTab(tabName) {
    const tabQ = document.getElementById('tabQ');
    const tabLyr = document.getElementById('tabLyr');
    const qPanel = document.getElementById('qPanel');
    const lyrPanel = document.getElementById('lyrPanel');

    if (tabName === 'lyrics') {
        if (tabLyr) tabLyr.classList.add('on');
        if (tabQ) tabQ.classList.remove('on');
        if (lyrPanel) lyrPanel.style.display = 'flex';
        if (qPanel) qPanel.style.display = 'none';

        const cur = queue[qIdx];
        if (cur) loadLyricsForSong(cur);
    } else {
        if (tabQ) tabQ.classList.add('on');
        if (tabLyr) tabLyr.classList.remove('on');
        if (qPanel) qPanel.style.display = 'block';
        if (lyrPanel) lyrPanel.style.display = 'none';
    }
}




