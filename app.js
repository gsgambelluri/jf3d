// --- STATE MANAGEMENT ---
let appState = {
    products: [],
    imagePool: [], // Stores all extracted unique base64 images
    selectedProductForImgChange: null, // Track which product is changing image
    orders: [],      // array of { id, clientName, products: [], totalPrice, status, payment, date, filamentDeducted, depositAmount, customProductionCost }
    designRequests: [], // array of { id, title, client, description, urls: [], status, completed, date, createdAt, completedAt }
    inventory: [],   // array of { id, brand, material, color, cost, weightGrams, remainingGrams }
    internalProducts: [], // New state storage for cost calculator items (Internal Catalog)
    cashMovements: [], // array of { id, type: 'expense'|'income', date, category, description, amount }
    orderFinancialMeta: {}, // map of orderId -> { depositAmount, customProductionCost, deleted, previousStatus }
    printers: [], // array of { id, brand, model, status, nozzle, buildVolume, arrivalLabel, hoursUsed, maintIntervalHours, lastMaintHours, paymentType, totalCost, installmentsTotal, installmentsPaid, installmentAmount, notes, maintenanceLogs: [] }
    whatsappSettings: {
        notifyOnNewOrder: true,
        notifyOnNewCost: true,
        notifyOnDesignRequest: true,
        recipients: [
            { enabled: true, name: 'Principal', phone: '+5491166123434', apiKey: '' },
            { enabled: true, name: 'Destinatario 2', phone: '', apiKey: '' }
        ]
    },
    settings: {
        brandName: "JF 3D",
        brandContact: "WhatsApp: +54 9 11 1234-5678 | Instagram: @jf3d.ok",
        catalogTitle: "CATÁLOGO DE PRODUCTOS",
        catalogSubtitle: "Impresiones 3D y Diseños Personalizados",
        backTitle: "¡Gracias por elegirnos!",
        backSubtitle: "Hacemos realidad tus ideas en 3D",
        accentColor: "#0099ff",
        textColor: "#1f2937",
        bgColor: "#ffffff",
        theme: "modern", // modern, luxury, industrial
        margins: "normal", // narrow, normal, wide
        logoImg: "logo.jpg",
        coverImg: "",
        showCover: true,
        showBack: true,
        productsPerPage: 4
    }
};

// --- INDEXEDDB STORAGE CONFIGURATION ---
const DB_NAME = "JF3D_Catalog_DB";
const STORE_NAME = "CatalogState";

function getDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 2);
        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('CatalogState')) {
                db.createObjectStore('CatalogState');
            }
            if (!db.objectStoreNames.contains('OrdersState')) {
                db.createObjectStore('OrdersState');
            }
            if (!db.objectStoreNames.contains('InventoryState')) {
                db.createObjectStore('InventoryState');
            }
        };
        request.onsuccess = (e) => resolve(e.target.result);
        request.onerror = (e) => reject(e.target.error);
    });
}

// --- DOM ELEMENTS ---
const elements = {
    dropZone: document.getElementById('drop-zone'),
    fileInput: document.getElementById('file-input'),
    loadingOverlay: document.getElementById('loading-overlay'),
    loadingText: document.getElementById('loading-text'),

    // View Panels
    panelSetup: document.getElementById('panel-setup'),
    panelEditor: document.getElementById('panel-editor'),
    panelPreview: document.getElementById('panel-preview'),
    panelRaw: document.getElementById('panel-raw'),

    // Tabs
    tabEditor: document.getElementById('tab-editor'),
    tabPreview: document.getElementById('tab-preview'),
    tabRaw: document.getElementById('tab-raw'),

    // Config controls in Sidebar
    sidebar: document.getElementById('sidebar-controls'),
    inputBrandName: document.getElementById('brand-name'),
    inputBrandContact: document.getElementById('brand-contact'),
    inputCatalogTitle: document.getElementById('catalog-title'),
    inputCatalogSubtitle: document.getElementById('catalog-subtitle'),
    inputBackTitle: document.getElementById('back-title'),
    inputBackSubtitle: document.getElementById('back-subtitle'),
    inputAccentColor: document.getElementById('accent-color'),
    inputTextColor: document.getElementById('text-color'),
    inputBgColor: document.getElementById('bg-color'),
    inputProductsPerPage: document.getElementById('prod-per-page'),
    checkboxShowCover: document.getElementById('show-cover'),
    checkboxShowBack: document.getElementById('show-back'),
    logoUpload: document.getElementById('logo-upload'),
    coverUpload: document.getElementById('cover-upload'),
    btnSelectCoverPool: document.getElementById('btn-select-cover-pool'),
    btnUseLogoCover: document.getElementById('btn-use-logo-cover'),

    // Lists & Containers
    productGrid: document.getElementById('product-grid'),
    rawContent: document.getElementById('raw-content'),
    previewSheets: document.getElementById('preview-sheets'),

    // Stats
    statProducts: document.getElementById('stat-products'),
    statPages: document.getElementById('stat-pages'),

    // Modal
    modalImageSelect: document.getElementById('modal-image-select'),
    imagePoolGrid: document.getElementById('image-pool-grid'),
    modalClose: document.getElementById('modal-close'),

    // Top-bar action button
    btnPrint: document.getElementById('btn-print'),
    btnReset: document.getElementById('btn-reset'),
    btnAddProduct: document.getElementById('btn-add-product')
};

// --- SUPABASE CLOUD DATABASE SERVICE ---
const DEFAULT_SUPABASE_URL = 'https://uhwadjswtcdarhidvqxr.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_miv4XL14Dlnc54TO_8ebiQ_4WeAVDzq';
let supabaseClient = null;

// --- DIRECT ACCESS (LOGIN REMOVED) ---
let currentAuthUser = { email: 'JF 3D Studio', isDirectAccess: true };

function clearAutofilledSearchInputs() {
    const searchIds = ['orders-search-input', 'dreq-search', 'internal-catalog-search', 'order-product-search', 'cash-orders-search'];
    let clearedAny = false;
    const randSuffix = Math.random().toString(36).slice(2, 8);
    searchIds.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.setAttribute('autocomplete', 'one-time-code');
        el.setAttribute('name', `jf3d_q_${id.replace(/-/g, '_')}_${randSuffix}`);
        if (el.value && document.activeElement !== el) {
            el.value = '';
            clearedAny = true;
        }
    });
    if (clearedAny) {
        if (typeof renderOrdersTable === 'function') renderOrdersTable();
        if (typeof renderDesignRequests === 'function') renderDesignRequests();
        if (typeof renderInternalProductTable === 'function') renderInternalProductTable();
    }
}

window.unlockApp = function () {
    const appCont = document.getElementById('app-container');
    if (appCont) appCont.classList.remove('auth-locked');
    clearAutofilledSearchInputs();
    setTimeout(clearAutofilledSearchInputs, 150);
};

window.lockApp = function () {
    // Login desactivado: la aplicación permanece siempre abierta
    unlockApp();
};

window.setUserSession = function (user) {
    currentAuthUser = user || { email: 'JF 3D Studio', isDirectAccess: true };
};

window.initAuth = async function () {
    // Acceso directo sin pantalla de login
    unlockApp();
};

window.logoutUser = async function () {
    // Sin login activo
};

window.initSupabase = async function () {
    if (localStorage.getItem('jf3d_cloud_disabled') === 'true') {
        updateCloudStatusBadge(false, 'Modo Local');
        await initAuth();
        return;
    }

    let url = localStorage.getItem('jf3d_supabase_url') || DEFAULT_SUPABASE_URL;
    const key = localStorage.getItem('jf3d_supabase_key') || DEFAULT_SUPABASE_KEY;

    updateCloudStatusBadge(false, 'Conectando...');

    if (!url || !key) {
        updateCloudStatusBadge(false, 'Modo Local');
        await initAuth();
        return;
    }

    // Clean URL in case /rest/v1 or trailing slashes were copied
    url = url.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');

    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        console.warn('Supabase SDK not loaded yet. Running in local mode.');
        updateCloudStatusBadge(false, 'Modo Local');
        await initAuth();
        return;
    }

    try {
        supabaseClient = window.supabase.createClient(url, key);

        // Acceso directo sin requerir sesión de login
        await initAuth();

        const { data, error } = await supabaseClient.from('inventory').select('id').limit(1);
        if (error) {
            console.error('Supabase connection error:', error);
            updateCloudStatusBadge(false, 'Error Conexión');
            return;
        }

        updateCloudStatusBadge(true, 'Nube Conectada');
        const btnDisconnect = document.getElementById('btn-disconnect-supabase');
        if (btnDisconnect) btnDisconnect.style.display = 'block';

        await syncFromCloud();
    } catch (err) {
        console.error('Failed to initialize Supabase client:', err);
        updateCloudStatusBadge(false, 'Error');
        await initAuth();
    }
};

function updateCloudStatusBadge(isConnected, text) {
    document.querySelectorAll('.cloud-status-dot').forEach(dot => {
        dot.className = 'cloud-status-dot ' + (isConnected ? 'connected' : 'offline');
    });
    document.querySelectorAll('.cloud-status-text').forEach(label => {
        label.textContent = text;
    });
    const label = document.getElementById('cloud-status-text') || document.getElementById('cloud-status-label');
    if (label) label.textContent = text;
}

window.openSupabaseModal = function () {
    const modal = document.getElementById('modal-supabase-config');
    if (!modal) return;

    const inputUrl = document.getElementById('supabase-url');
    const inputKey = document.getElementById('supabase-anon-key');
    const btnDisconnect = document.getElementById('btn-disconnect-supabase');

    if (inputUrl) inputUrl.value = localStorage.getItem('jf3d_supabase_url') || DEFAULT_SUPABASE_URL;
    if (inputKey) inputKey.value = localStorage.getItem('jf3d_supabase_key') || DEFAULT_SUPABASE_KEY;
    if (btnDisconnect) btnDisconnect.style.display = supabaseClient ? 'block' : 'none';

    modal.classList.add('active');
};

window.closeSupabaseModal = function () {
    const modal = document.getElementById('modal-supabase-config');
    if (modal) modal.classList.remove('active');
};

window.saveSupabaseConfig = async function () {
    let url = document.getElementById('supabase-url')?.value.trim();
    const key = document.getElementById('supabase-anon-key')?.value.trim();

    if (!url || !key) {
        alert('Por favor, ingresa tanto la URL del Proyecto como la Anon Public Key de Supabase.');
        return;
    }

    // Auto-clean URL
    url = url.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');

    localStorage.removeItem('jf3d_cloud_disabled');
    localStorage.setItem('jf3d_supabase_url', url);
    localStorage.setItem('jf3d_supabase_key', key);

    closeSupabaseModal();
    showToast('Conectando a Supabase...');
    await initSupabase();
};

window.disconnectSupabase = function () {
    if (confirm('¿Deseas desconectar la base de datos en la nube y volver al Modo Local?')) {
        localStorage.setItem('jf3d_cloud_disabled', 'true');
        localStorage.removeItem('jf3d_supabase_url');
        localStorage.removeItem('jf3d_supabase_key');
        supabaseClient = null;
        updateCloudStatusBadge(false, 'Modo Local');
        const btnDisconnect = document.getElementById('btn-disconnect-supabase');
        if (btnDisconnect) btnDisconnect.style.display = 'none';
        closeSupabaseModal();
        showToast('Desconectado de la nube. Modo Local activo.');
    }
};

window.syncFromCloud = async function () {
    if (!supabaseClient) return;

    updateCloudStatusBadge(false, 'Sincronizando...');
    try {
        const { data: cloudInv } = await supabaseClient.from('inventory').select('*');
        const { data: cloudOrders } = await supabaseClient.from('orders').select('*');
        let cloudDesignRequests = null;
        try {
            const { data: dreqData } = await supabaseClient.from('design_requests').select('*');
            cloudDesignRequests = dreqData;
        } catch (e) { }
        const { data: cloudInternal } = await supabaseClient.from('internal_products').select('*');
        const { data: cloudPublic } = await supabaseClient.from('public_products').select('*');
        const { data: cloudSettings } = await supabaseClient.from('app_settings').select('*');

        const hasCloudData = (cloudInv && cloudInv.length > 0) ||
            (cloudOrders && cloudOrders.length > 0) ||
            (cloudDesignRequests && cloudDesignRequests.length > 0) ||
            (cloudInternal && cloudInternal.length > 0) ||
            (cloudPublic && cloudPublic.length > 0);

        if (hasCloudData) {
            if (cloudInv && cloudInv.length > 0) {
                appState.inventory = cloudInv.map(r => ({
                    id: r.id,
                    brand: r.brand,
                    material: r.material,
                    color: r.color,
                    cost: parseFloat(r.cost) || 12000,
                    weightGrams: parseFloat(r.weight_grams) || 1000,
                    remainingGrams: parseFloat(r.remaining_grams) || 1000
                }));
            }

            if (cloudOrders && cloudOrders.length > 0) {
                appState.orders = cloudOrders.map(r => {
                    const rawItems = Array.isArray(r.products) && r.products.length > 0 && typeof r.products[0] === 'object' ? r.products : [];
                    const noteItems = rawItems.filter(it => it && (it.isCustomOptional || it.isPersonalization) && !it.isExtraCost);
                    const extraItem = rawItems.find(it => it && it.isExtraCost);
                    const regularItems = rawItems.filter(it => it && !it.isCustomOptional && !it.isPersonalization && !it.isExtraCost);
                    const extractedPersonalization = noteItems.map(it => it.title).filter(Boolean).join(' • ');

                    const productsList = Array.isArray(r.products)
                        ? r.products
                            .filter(p => !(typeof p === 'object' && p !== null && (p.isCustomOptional || p.isPersonalization || p.isExtraCost)))
                            .map(p => typeof p === 'object' && p !== null ? `${p.quantity > 1 ? p.quantity + 'x ' : ''}${p.title}` : p)
                        : [];
                    const qty = parseFloat(r.quantity) || (regularItems.reduce((acc, it) => acc + (it.quantity || 1), 0)) || (productsList.length || 1);
                    const finalP = parseFloat(r.final_price) || parseFloat(r.total_price) || 0;
                    const sugTotalP = parseFloat(r.suggested_total_price) || finalP;
                    const sugUnitP = parseFloat(r.suggested_unit_price) || (qty > 0 ? sugTotalP / qty : 0);

                    return {
                        id: r.id,
                        clientName: r.client_name,
                        orderDate: r.order_date || r.date,
                        deliveryDate: r.date,
                        date: r.date,
                        quantity: qty,
                        suggestedUnitPrice: sugUnitP,
                        suggestedTotalPrice: sugTotalP,
                        finalPrice: finalP,
                        totalPrice: finalP,
                        products: productsList,
                        items: rawItems,
                        customProduct: extractedPersonalization || '',
                        personalization: extractedPersonalization || '',
                        extraCostDesc: extraItem?.title || '',
                        extraCostAmount: Number(extraItem?.amount || 0),
                        extraCostMode: extraItem?.mode || 'total',
                        extraCostTotal: Number(extraItem?.total || 0),
                        extraCostAddToPrice: extraItem ? (extraItem.addToPrice !== false) : true,
                        status: r.status,
                        payment: r.payment,
                        filamentDeducted: !!r.filament_deducted
                    };
                });
            }

            if (cloudDesignRequests && cloudDesignRequests.length > 0) {
                appState.designRequests = cloudDesignRequests.map(r => ({
                    id: r.id,
                    title: r.title,
                    client: r.client || '',
                    description: r.description || '',
                    urls: Array.isArray(r.urls) ? r.urls : [],
                    status: r.status || (r.completed ? 'Realizado' : 'Pendiente'),
                    completed: !!r.completed,
                    date: r.date || r.created_at || '',
                    createdAt: r.created_at || r.date || '',
                    completedAt: r.completed_at || null
                }));
            }

            if (cloudInternal && cloudInternal.length > 0) {
                appState.internalProducts = cloudInternal.map(r => ({
                    id: r.id,
                    title: r.title,
                    weightGrams: parseFloat(r.weight_grams) || 0,
                    hours: parseFloat(r.hours) || 0,
                    spoolId: r.spool_id,
                    materialCost: parseFloat(r.material_cost) || 0,
                    errorMarginPercent: parseFloat(r.error_margin_percent) || 10,
                    errorMarginCost: parseFloat(r.error_margin_cost) || 0,
                    electricityRate: parseFloat(r.electricity_rate) || 15,
                    electricityCost: parseFloat(r.electricity_cost) || 0,
                    depreciationRate: parseFloat(r.depreciation_rate) || 25,
                    depreciationCost: parseFloat(r.depreciation_cost) || 0,
                    netCost: parseFloat(r.net_cost) || 0,
                    markupPercent: parseFloat(r.markup_percent) || 150,
                    profitCost: parseFloat(r.profit_cost) || 0,
                    suggestedPrice: parseFloat(r.suggested_price) || 0,
                    category: r.category || 'Calculado',
                    imageSrc: r.image_src || ''
                }));
            }

            if (cloudPublic && cloudPublic.length > 0) {
                appState.products = cloudPublic.map(r => ({
                    id: r.id,
                    internalProdId: r.internal_prod_id,
                    title: r.title,
                    description: r.description,
                    price: r.price,
                    category: r.category,
                    imageSrc: r.image_src
                }));
            }

            if (cloudSettings && cloudSettings.length > 0) {
                cloudSettings.forEach(s => {
                    if (s.key === 'costSettings') appState.costSettings = s.value;
                    if (s.key === 'appSettings') appState.settings = { ...appState.settings, ...s.value };
                    if (s.key === 'cashMovements' && Array.isArray(s.value)) {
                        appState.cashMovements = s.value;
                    }
                    if (s.key === 'printers' && Array.isArray(s.value)) {
                        appState.printers = s.value;
                    }
                    if (s.key === 'orderFinancialMeta' && s.value && typeof s.value === 'object') {
                        appState.orderFinancialMeta = s.value;
                    }
                    if (s.key === 'whatsappSettings' && s.value) {
                        appState.whatsappSettings = {
                            ...appState.whatsappSettings,
                            ...s.value
                        };
                        try { localStorage.setItem('jf3d_whatsapp_settings', JSON.stringify(appState.whatsappSettings)); } catch (e) { }
                    }
                });
            }

            if (appState.orders && appState.orderFinancialMeta) {
                appState.orders.forEach(o => {
                    const meta = appState.orderFinancialMeta[o.id];
                    if (meta) {
                        if (meta.depositAmount !== undefined) o.depositAmount = meta.depositAmount;
                        if (meta.customProductionCost !== undefined) o.customProductionCost = meta.customProductionCost;
                        if (meta.deleted !== undefined) o.deleted = meta.deleted;
                        if (meta.previousStatus !== undefined) o.previousStatus = meta.previousStatus;
                        if (meta.customProduct && !o.customProduct) o.customProduct = meta.customProduct;
                        if (meta.personalization && !o.personalization) o.personalization = meta.personalization;
                        if (meta.extraCostTotal !== undefined && !o.extraCostTotal) {
                            o.extraCostDesc = meta.extraCostDesc || '';
                            o.extraCostAmount = Number(meta.extraCostAmount || 0);
                            o.extraCostMode = meta.extraCostMode || 'total';
                            o.extraCostTotal = Number(meta.extraCostTotal || 0);
                            o.extraCostAddToPrice = meta.extraCostAddToPrice !== false;
                        }
                    }
                });
            }

            saveStateToStorage();
            if (typeof updateWhatsAppStatusBadge === 'function') updateWhatsAppStatusBadge();
            syncCostInputsFromState();
            syncSidebarInputsFromState();
            updateFilamentDropdown();
            renderInventoryGrid();
            renderOrdersTable();
            if (typeof renderCashModule === 'function') renderCashModule();
            if (typeof renderPrintersModule === 'function') renderPrintersModule();
            renderDesignRequests();
            renderInternalProductTable();
            renderProductCardsInEditor();
            updatePreviewAndStats();
            updateDashboardData();

            updateCloudStatusBadge(true, 'Nube Conectada');
            showToast('¡Datos sincronizados exitosamente con Supabase!');
        } else {
            await pushAllToCloud();
            updateCloudStatusBadge(true, 'Nube Conectada');
            showToast('Base de datos inicializada con tus datos locales.');
        }
    } catch (err) {
        console.error('Error syncing from cloud:', err);
        updateCloudStatusBadge(true, 'Nube Conectada');
    }
};

window.pushAllToCloud = async function () {
    if (!supabaseClient) return;
    try {
        if (appState.inventory && appState.inventory.length > 0) {
            for (const s of appState.inventory) { await pushInventoryToCloud(s); }
        }
        if (appState.orders && appState.orders.length > 0) {
            for (const o of appState.orders) { await pushOrderToCloud(o); }
        }
        if (appState.designRequests && appState.designRequests.length > 0) {
            for (const d of appState.designRequests) { await pushDesignRequestToCloud(d); }
        }
        if (appState.internalProducts && appState.internalProducts.length > 0) {
            for (const p of appState.internalProducts) { await pushInternalProductToCloud(p); }
        }
        if (appState.products && appState.products.length > 0) {
            for (const p of appState.products) { await pushPublicProductToCloud(p); }
        }
        await pushSettingsToCloud();
    } catch (err) {
        console.error('Error pushing all to cloud:', err);
    }
};

window.pushInventoryToCloud = async function (spool) {
    if (!supabaseClient || !spool) return;
    try {
        await supabaseClient.from('inventory').upsert({
            id: spool.id,
            brand: spool.brand,
            material: spool.material,
            color: spool.color,
            cost: spool.cost,
            weight_grams: spool.weightGrams,
            remaining_grams: spool.remainingGrams
        });
    } catch (e) { console.error('Cloud inventory upsert failed:', e); }
};

window.deleteInventoryFromCloud = async function (id) {
    if (!supabaseClient || !id) return;
    try { await supabaseClient.from('inventory').delete().eq('id', id); } catch (e) { }
};

window.pushOrderToCloud = async function (order) {
    if (!supabaseClient || !order) return;
    try {
        const payload = {
            id: order.id,
            client_name: order.clientName,
            products: order.items && order.items.length > 0 ? order.items : order.products,
            total_price: order.finalPrice !== undefined ? order.finalPrice : order.totalPrice,
            status: order.status,
            payment: order.payment,
            date: order.deliveryDate || order.date,
            filament_deducted: order.filamentDeducted
        };

        if (order.orderDate) payload.order_date = order.orderDate;
        if (order.quantity !== undefined) payload.quantity = order.quantity;
        if (order.suggestedUnitPrice !== undefined) payload.suggested_unit_price = order.suggestedUnitPrice;
        if (order.suggestedTotalPrice !== undefined) payload.suggested_total_price = order.suggestedTotalPrice;
        if (order.finalPrice !== undefined) payload.final_price = order.finalPrice;

        const { error } = await supabaseClient.from('orders').upsert(payload);
        if (error) {
            console.warn('Upsert con campos extendidos falló, reintentando con esquema base:', error.message);
            delete payload.order_date;
            delete payload.quantity;
            delete payload.suggested_unit_price;
            delete payload.suggested_total_price;
            delete payload.final_price;
            await supabaseClient.from('orders').upsert(payload);
        }
    } catch (e) { console.error('Cloud order upsert failed:', e); }
};

window.deleteOrderFromCloud = async function (id) {
    if (!supabaseClient || !id) return;
    try { await supabaseClient.from('orders').delete().eq('id', id); } catch (e) { }
};

window.pushDesignRequestToCloud = async function (req) {
    if (!supabaseClient || !req) return;
    try {
        await supabaseClient.from('design_requests').upsert({
            id: req.id,
            title: req.title,
            client: req.client || '',
            description: req.description || '',
            urls: req.urls || [],
            status: req.status || 'Pendiente',
            completed: !!req.completed,
            date: req.date || req.createdAt || '',
            created_at: req.createdAt || req.date || '',
            completed_at: req.completedAt || null
        });
    } catch (e) {
        console.warn('Cloud design request upsert skipped:', e.message);
    }
};

window.deleteDesignRequestFromCloud = async function (id) {
    if (!supabaseClient || !id) return;
    try { await supabaseClient.from('design_requests').delete().eq('id', id); } catch (e) { }
};

window.pushInternalProductToCloud = async function (prod) {
    if (!supabaseClient || !prod) return;
    try {
        await supabaseClient.from('internal_products').upsert({
            id: prod.id,
            title: prod.title,
            weight_grams: prod.weightGrams,
            hours: prod.hours,
            spool_id: prod.spoolId || null,
            material_cost: prod.materialCost,
            error_margin_percent: prod.errorMarginPercent,
            error_margin_cost: prod.errorMarginCost,
            electricity_rate: prod.electricityRate,
            electricity_cost: prod.electricityCost,
            depreciation_rate: prod.depreciationRate,
            depreciation_cost: prod.depreciationCost,
            net_cost: prod.netCost,
            markup_percent: prod.markupPercent,
            profit_cost: prod.profitCost,
            suggested_price: prod.suggestedPrice,
            category: prod.category || 'Calculado',
            image_src: (prod.imageSrc && prod.imageSrc.length < 500000) ? prod.imageSrc : ''
        });
    } catch (e) { console.error('Cloud internal product upsert failed:', e); }
};

window.deleteInternalProductFromCloud = async function (id) {
    if (!supabaseClient || !id) return;
    try { await supabaseClient.from('internal_products').delete().eq('id', id); } catch (e) { }
};

window.pushPublicProductToCloud = async function (prod) {
    if (!supabaseClient || !prod) return;
    try {
        await supabaseClient.from('public_products').upsert({
            id: prod.id,
            internal_prod_id: prod.internalProdId || null,
            title: prod.title,
            description: prod.description || '',
            price: prod.price || '$ 0.00',
            category: prod.category || 'General',
            image_src: (prod.imageSrc && prod.imageSrc.length < 500000) ? prod.imageSrc : ''
        });
    } catch (e) { console.error('Cloud public product upsert failed:', e); }
};

window.deletePublicProductFromCloud = async function (id) {
    if (!supabaseClient || !id) return;
    try { await supabaseClient.from('public_products').delete().eq('id', id); } catch (e) { }
};

window.pushSettingsToCloud = async function () {
    if (!supabaseClient) return;
    try {
        if (appState.costSettings) {
            await supabaseClient.from('app_settings').upsert({
                key: 'costSettings',
                value: appState.costSettings,
                updated_at: new Date().toISOString()
            });
        }
        if (appState.settings) {
            await supabaseClient.from('app_settings').upsert({
                key: 'appSettings',
                value: appState.settings,
                updated_at: new Date().toISOString()
            });
        }
        if (appState.whatsappSettings) {
            await supabaseClient.from('app_settings').upsert({
                key: 'whatsappSettings',
                value: appState.whatsappSettings,
                updated_at: new Date().toISOString()
            });
        }
        if (Array.isArray(appState.cashMovements)) {
            await supabaseClient.from('app_settings').upsert({
                key: 'cashMovements',
                value: appState.cashMovements,
                updated_at: new Date().toISOString()
            });
        }
        if (appState.orderFinancialMeta) {
            await supabaseClient.from('app_settings').upsert({
                key: 'orderFinancialMeta',
                value: appState.orderFinancialMeta,
                updated_at: new Date().toISOString()
            });
        }
        if (Array.isArray(appState.printers) && appState.printers.length > 0) {
            await supabaseClient.from('app_settings').upsert({
                key: 'printers',
                value: appState.printers,
                updated_at: new Date().toISOString()
            });
        }
    } catch (e) { console.error('Cloud settings upsert failed:', e); }
};

// --- WHATSAPP AUTOMATIC NOTIFICATIONS SERVICE (DIRECT ENGINE - 2 NUMBERS, NO API KEYS) ---
let waEngineStatus = 'connecting'; // 'connecting' | 'qr' | 'connected' | 'disconnected'
let waStatusPollTimer = null;

function getWhatsAppSettings() {
    if (!appState.whatsappSettings) {
        try {
            const cached = localStorage.getItem('jf3d_whatsapp_settings');
            if (cached) {
                appState.whatsappSettings = JSON.parse(cached);
            }
        } catch (e) { }
    }
    if (!appState.whatsappSettings || !Array.isArray(appState.whatsappSettings.recipients)) {
        appState.whatsappSettings = {
            notifyOnNewOrder: true,
            notifyOnNewCost: true,
            notifyOnDesignRequest: true,
            recipients: [
                { enabled: true, name: 'Principal', phone: '+5491166123434' },
                { enabled: true, name: 'Destinatario 2', phone: '' }
            ]
        };
    }
    while (appState.whatsappSettings.recipients.length < 2) {
        appState.whatsappSettings.recipients.push({
            enabled: true,
            name: `Destinatario ${appState.whatsappSettings.recipients.length + 1}`,
            phone: ''
        });
    }
    if (!appState.whatsappSettings.recipients[0].phone && !appState.whatsappSettings.recipients[1].phone) {
        appState.whatsappSettings.recipients[0].phone = '+5491166123434';
        if (!appState.whatsappSettings.recipients[0].name || appState.whatsappSettings.recipients[0].name === 'Destinatario 1') {
            appState.whatsappSettings.recipients[0].name = 'Principal';
        }
    }
    return appState.whatsappSettings;
}

async function callLocalWhatsAppApi(endpoint, options = {}, timeoutMs = 2500) {
    const wa = getWhatsAppSettings();
    const mode = wa.engineMode || 'auto';
    const customUrl = (wa.customServerUrl || '').trim().replace(/\/+$/, '');
    const candidates = [];

    const [actionName, queryRest] = endpoint.split('?');
    const extraQuery = queryRest ? `&${queryRest}` : '';

    const addBaseCandidates = (base, timeout) => {
        candidates.push({ url: `${base}/api/whatsapp?action=${actionName}${extraQuery}`, timeout, base: base || 'cloud' });
        candidates.push({ url: `${base}/api/whatsapp/${endpoint}`, timeout, base: base || 'cloud' });
    };

    if (customUrl && mode !== 'cloud') {
        addBaseCandidates(customUrl, 2500);
    }

    if (window.location.port === '8080') {
        addBaseCandidates('', Math.max(timeoutMs, 5500));
    } else {
        if (mode !== 'cloud') {
            addBaseCandidates('http://localhost:8080', 1800);
            addBaseCandidates('http://127.0.0.1:8080', 1200);
        }
        if (mode !== 'local') {
            addBaseCandidates('', Math.max(timeoutMs, 9000));
        }
    }

    for (const cand of candidates) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), cand.timeout);
        try {
            const res = await fetch(cand.url, {
                ...options,
                cache: 'no-store',
                signal: controller.signal
            });
            clearTimeout(timer);
            const contentType = res.headers.get('content-type') || '';
            if (!contentType.includes('application/json')) {
                continue;
            }
            const data = await res.json();
            return { ok: res.ok, status: res.status, data, base: cand.base };
        } catch (e) {
            clearTimeout(timer);
        }
    }
    return null;
}

let isCloudPairWatcherRunning = false;
async function ensureCloudPairingListener() {
    if (isCloudPairWatcherRunning) return;
    const modal = document.getElementById('modal-whatsapp-config');
    if (!modal || !modal.classList.contains('active')) return;

    isCloudPairWatcherRunning = true;
    try {
        const res = await fetch('/api/whatsapp?action=pair', { cache: 'no-store' });
        if (res.ok) {
            const data = await res.json();
            if (data && data.status === 'connected') {
                fetchWhatsAppEngineStatus();
            }
        }
    } catch (e) {
    } finally {
        isCloudPairWatcherRunning = false;
    }
}

async function updateWhatsAppDiagnosticBar(data, channelSource) {
    const badgeEl = document.getElementById('wa-diag-status-badge');
    const channelEl = document.getElementById('wa-diag-channel');
    const queueEl = document.getElementById('wa-diag-queue');

    if (badgeEl) {
        if (data && data.status === 'connected') {
            badgeEl.textContent = '🟢 Conectado y Activo';
            badgeEl.style.color = '#25D366';
            badgeEl.style.background = 'rgba(37, 211, 102, 0.15)';
        } else if (data && data.status === 'qr' && data.qrDataUrl) {
            badgeEl.textContent = '📱 Código QR Listo';
            badgeEl.style.color = '#38bdf8';
            badgeEl.style.background = 'rgba(56, 189, 248, 0.15)';
        } else {
            badgeEl.textContent = '🔄 Generando / Conectando...';
            badgeEl.style.color = '#f59e0b';
            badgeEl.style.background = 'rgba(245, 158, 11, 0.15)';
        }
    }

    if (channelEl) {
        const isLocal = (data && data.mode === 'local') || (channelSource && channelSource.includes('localhost')) || window.location.port === '8080';
        channelEl.textContent = isLocal ? '⚡ Canal: Motor Local' : '☁️ Canal: Nube Productiva';
    }

    if (queueEl) {
        try {
            const outbox = await readCloudWhatsAppOutbox();
            const pendingCount = (outbox.messages || []).filter(m => m && m.status === 'pending').length;
            queueEl.textContent = `📬 Cola: ${pendingCount}`;
        } catch (e) { }
    }
}

function getSupabaseRestCredentials() {
    const url = (localStorage.getItem('jf3d_supabase_url') || DEFAULT_SUPABASE_URL || '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
    const key = localStorage.getItem('jf3d_supabase_key') || DEFAULT_SUPABASE_KEY || '';
    return { url, key };
}

let waResettingUntil = 0;

async function fetchCloudWhatsAppState() {
    const { url, key } = getSupabaseRestCredentials();
    if (!url || !key) return null;
    try {
        const res = await fetch(`${url}/rest/v1/app_settings?key=eq.whatsappEngineState&select=value,updated_at`, {
            headers: {
                'apikey': key,
                'Authorization': `Bearer ${key}`
            },
            cache: 'no-store'
        });
        if (!res.ok) return null;
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0 && rows[0].value) {
            return rows[0].value;
        }
    } catch (e) { }
    return null;
}

async function writeCloudWhatsAppState(stateObj) {
    const { url, key } = getSupabaseRestCredentials();
    if (!url || !key) return false;
    try {
        const res = await fetch(`${url}/rest/v1/app_settings?on_conflict=key`, {
            method: 'POST',
            headers: {
                'apikey': key,
                'Authorization': `Bearer ${key}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({
                key: 'whatsappEngineState',
                value: stateObj,
                updated_at: new Date().toISOString()
            })
        });
        return res.ok;
    } catch (e) {
        return false;
    }
}

async function readCloudWhatsAppOutbox() {
    const { url, key } = getSupabaseRestCredentials();
    if (!url || !key) return { messages: [] };
    try {
        const res = await fetch(`${url}/rest/v1/app_settings?key=eq.whatsappOutbox&select=value`, {
            headers: {
                'apikey': key,
                'Authorization': `Bearer ${key}`
            },
            cache: 'no-store'
        });
        if (res.ok) {
            const rows = await res.json();
            if (Array.isArray(rows) && rows.length > 0 && rows[0].value) {
                return rows[0].value;
            }
        }
    } catch (e) { }
    return { messages: [] };
}

async function writeCloudWhatsAppOutbox(outbox) {
    const { url, key } = getSupabaseRestCredentials();
    if (!url || !key) return false;
    try {
        const res = await fetch(`${url}/rest/v1/app_settings?on_conflict=key`, {
            method: 'POST',
            headers: {
                'apikey': key,
                'Authorization': `Bearer ${key}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({
                key: 'whatsappOutbox',
                value: outbox,
                updated_at: new Date().toISOString()
            })
        });
        return res.ok;
    } catch (e) {
        return false;
    }
}

async function dispatchWhatsAppMessage(phones, text, imageDataUrl = null) {
    // 1. Try direct local connection first
    const localRes = await callLocalWhatsAppApi('send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phones, text, imageDataUrl })
    }, 8000);

    if (localRes !== null) {
        return { ok: localRes.ok && !!(localRes.data && localRes.data.ok), data: localRes.data || {} };
    }

    // 2. Fallback to Cloud Bridge (for Production Vercel/Netlify or mobile devices)
    const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const outbox = await readCloudWhatsAppOutbox();
    if (!Array.isArray(outbox.messages)) outbox.messages = [];
    outbox.messages.push({
        id: msgId,
        phones,
        text,
        imageDataUrl: imageDataUrl || null,
        status: 'pending',
        createdAt: Date.now()
    });
    const saved = await writeCloudWhatsAppOutbox(outbox);
    if (!saved) {
        return { ok: false, data: { ok: false, error: 'No se pudo conectar con el puente de WhatsApp.' } };
    }

    // Poll up to ~8 seconds for the engine to confirm delivery
    for (let i = 0; i < 7; i++) {
        await new Promise(r => setTimeout(r, 1150));
        const currentOutbox = await readCloudWhatsAppOutbox();
        const found = (currentOutbox.messages || []).find(m => m && m.id === msgId);
        if (found && found.status !== 'pending') {
            if (found.status === 'sent') {
                return { ok: true, data: { ok: true, sent: found.sent || phones } };
            } else {
                return {
                    ok: false,
                    data: {
                        ok: false,
                        error: found.error || 'Escanea el código QR por única vez en Alertas WhatsApp.',
                        needsQr: !!found.needsQr
                    }
                };
            }
        }
    }

    return {
        ok: false,
        data: {
            ok: false,
            error: 'El motor de WhatsApp requiere vincular nuevamente el código QR.',
            needsQr: true
        }
    };
}

window.fetchWhatsAppEngineStatus = async function (opts = {}) {
    const loadingEl = document.getElementById('wa-engine-loading');
    const loadingTextEl = document.getElementById('wa-engine-loading-text');
    const qrBox = document.getElementById('wa-engine-qr-box');
    const qrImg = document.getElementById('wa-engine-qr-img');
    const connectedBox = document.getElementById('wa-engine-connected-box');
    const connectedInfo = document.getElementById('wa-engine-connected-info');

    if (opts.manual) {
        showToast('🔍 Verificando estado del motor de WhatsApp...');
    }

    try {
        let data = null;
        let isFromCloud = false;
        let channelBase = '';
        const statusEndpoint = opts.manual ? 'status?fresh=1' : 'status';
        const localRes = await callLocalWhatsAppApi(statusEndpoint, { method: 'GET' }, opts.manual ? 7500 : 2500);
        if (localRes && localRes.ok && localRes.data) {
            data = localRes.data;
            channelBase = localRes.base || '';
        } else {
            data = await fetchCloudWhatsAppState();
            isFromCloud = true;
        }

        // Ignore stale 'connected' or old 'qr' state while a manual QR reset is in progress
        if (Date.now() < waResettingUntil && data && data.status === 'connected') {
            data = { status: 'connecting', qrDataUrl: null, heartbeatAt: Date.now() };
        }

        const wa = getWhatsAppSettings();
        const autoHeal = wa.autoHeal !== false;

        // If reading from Cloud Bridge and state is missing or stale (>40s) and not connected, auto-heal by requesting fresh status/QR
        if (isFromCloud && (!data || (data.status !== 'connected' && (!data.heartbeatAt || (Date.now() - data.heartbeatAt > 40000)))) && Date.now() > waResettingUntil) {
            if (autoHeal) {
                const freshRes = await callLocalWhatsAppApi('status?fresh=1', { method: 'GET' }, 8500);
                if (freshRes && freshRes.ok && freshRes.data) {
                    data = freshRes.data;
                    isFromCloud = false;
                } else {
                    ensureCloudPairingListener();
                }
            }
        }

        updateWhatsAppDiagnosticBar(data, channelBase);

        if (!data) {
            if (qrBox) qrBox.style.display = 'none';
            if (connectedBox) connectedBox.style.display = 'none';
            if (loadingEl) loadingEl.style.display = 'flex';
            if (loadingTextEl) loadingTextEl.textContent = '⏳ Inicializando motor de WhatsApp... Usa "🔄 Nuevo Código QR" o "🧹 Reparar Todo" abajo si demora.';
            return null;
        }

        waEngineStatus = data.status || 'disconnected';

        if (data.status === 'connected') {
            if (loadingEl) loadingEl.style.display = 'none';
            if (qrBox) qrBox.style.display = 'none';
            if (connectedBox) connectedBox.style.display = 'flex';
            if (connectedInfo) {
                connectedInfo.textContent = data.userPhone
                    ? `Cuenta emisora vinculada: +${data.userPhone} (${data.userName || 'WhatsApp'})`
                    : 'Vinculado y listo para enviar en segundo plano';
            }
            if (opts.manual) showToast('✅ Motor de WhatsApp conectado y listo.');
        } else if (data.status === 'qr' && data.qrDataUrl) {
            waResettingUntil = 0;
            if (loadingEl) loadingEl.style.display = 'none';
            if (connectedBox) connectedBox.style.display = 'none';
            if (qrBox) qrBox.style.display = 'flex';
            if (qrImg) qrImg.src = data.qrDataUrl;
            if (data.mode === 'serverless') {
                ensureCloudPairingListener();
            }
            if (opts.manual) showToast('📱 Código QR listo para escanear.');
        } else {
            if (qrBox) qrBox.style.display = 'none';
            if (connectedBox) connectedBox.style.display = 'none';
            if (loadingEl) loadingEl.style.display = 'flex';
            if (loadingTextEl) loadingTextEl.textContent = '⏳ Generando código QR de vinculación con WhatsApp...';
        }

        updateWhatsAppStatusBadge();
        return data;
    } catch (e) {
        if (qrBox) qrBox.style.display = 'none';
        if (connectedBox) connectedBox.style.display = 'none';
        if (loadingEl) loadingEl.style.display = 'flex';
        if (loadingTextEl) loadingTextEl.textContent = '⏳ Conectando con el motor de WhatsApp...';
        return null;
    }
};

window.restartWhatsAppEngineFromUI = async function () {
    const loadingEl = document.getElementById('wa-engine-loading');
    const loadingTextEl = document.getElementById('wa-engine-loading-text');
    const qrBox = document.getElementById('wa-engine-qr-box');
    const qrImg = document.getElementById('wa-engine-qr-img');
    const connectedBox = document.getElementById('wa-engine-connected-box');

    if (qrBox) qrBox.style.display = 'none';
    if (connectedBox) connectedBox.style.display = 'none';
    if (loadingEl) loadingEl.style.display = 'flex';
    if (loadingTextEl) loadingTextEl.textContent = '⚡ Reiniciando motor de WhatsApp y reconectando...';
    showToast('⚡ Reiniciando motor de WhatsApp...');

    try {
        const [restartSettled] = await Promise.allSettled([
            callLocalWhatsAppApi('restart', { method: 'POST' }, 8500),
            (async () => {
                const outbox = await readCloudWhatsAppOutbox();
                outbox.restartRequest = {
                    id: `restart_${Date.now()}`,
                    status: 'pending',
                    requestedAt: Date.now()
                };
                await writeCloudWhatsAppOutbox(outbox);
            })()
        ]);

        const restartRes = restartSettled.status === 'fulfilled' ? restartSettled.value : null;
        if (restartRes && restartRes.ok && restartRes.data) {
            if (restartRes.data.status === 'connected') {
                showToast('✅ Motor reiniciado y reconectado con éxito.');
                fetchWhatsAppEngineStatus();
                return;
            }
            if (restartRes.data.qrDataUrl) {
                waEngineStatus = 'qr';
                if (loadingEl) loadingEl.style.display = 'none';
                if (connectedBox) connectedBox.style.display = 'none';
                if (qrBox) qrBox.style.display = 'flex';
                if (qrImg) qrImg.src = restartRes.data.qrDataUrl;
                updateWhatsAppDiagnosticBar(restartRes.data, restartRes.base);
                updateWhatsAppStatusBadge();
                if (restartRes.data.mode === 'serverless') ensureCloudPairingListener();
                showToast('📱 Motor reiniciado. Escanea el código QR.');
                return;
            }
        }

        setTimeout(() => fetchWhatsAppEngineStatus(), 1200);
        setTimeout(() => fetchWhatsAppEngineStatus(), 2800);
    } catch (e) {
        showToast('Reintentando reinicio del motor...');
    }
};

window.repairWhatsAppEngineFromUI = async function () {
    const loadingEl = document.getElementById('wa-engine-loading');
    const loadingTextEl = document.getElementById('wa-engine-loading-text');
    const qrBox = document.getElementById('wa-engine-qr-box');
    const connectedBox = document.getElementById('wa-engine-connected-box');

    if (qrBox) qrBox.style.display = 'none';
    if (connectedBox) connectedBox.style.display = 'none';
    if (loadingEl) loadingEl.style.display = 'flex';
    if (loadingTextEl) loadingTextEl.textContent = '🧹 Limpiando cola, reseteando credenciales y reparando motor...';
    showToast('🧹 Reparando conexión y limpiando cola de WhatsApp...');

    await writeCloudWhatsAppOutbox({
        messages: [],
        resetRequest: {
            id: `repair_${Date.now()}`,
            status: 'pending',
            requestedAt: Date.now()
        },
        restartRequest: null
    });

    await resetWhatsAppQr();
};

window.clearWhatsAppQueueFromUI = async function () {
    await writeCloudWhatsAppOutbox({ messages: [], resetRequest: null, restartRequest: null });
    showToast('🗑️ Cola de mensajes pendientes vaciada.');
    fetchWhatsAppEngineStatus();
};

window.toggleWhatsAppAdvancedPanel = function () {
    const panel = document.getElementById('wa-advanced-panel');
    if (!panel) return;
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
};

window.onWhatsAppAdvancedConfigChange = function () {
    const wa = getWhatsAppSettings();
    const modeEl = document.getElementById('wa-engine-mode');
    const urlEl = document.getElementById('wa-custom-server-url');
    const healEl = document.getElementById('wa-auto-heal');

    if (modeEl) wa.engineMode = modeEl.value || 'auto';
    if (urlEl) wa.customServerUrl = (urlEl.value || '').trim();
    if (healEl) wa.autoHeal = healEl.checked !== false;

    appState.whatsappSettings = wa;
    try { localStorage.setItem('jf3d_whatsapp_settings', JSON.stringify(wa)); } catch (e) { }
    fetchWhatsAppEngineStatus();
};

window.resetWhatsAppQr = async function () {
    const loadingEl = document.getElementById('wa-engine-loading');
    const loadingTextEl = document.getElementById('wa-engine-loading-text');
    const qrBox = document.getElementById('wa-engine-qr-box');
    const qrImg = document.getElementById('wa-engine-qr-img');
    const connectedBox = document.getElementById('wa-engine-connected-box');

    waResettingUntil = Date.now() + 5000;
    waEngineStatus = 'connecting';
    updateWhatsAppStatusBadge();

    if (qrBox) qrBox.style.display = 'none';
    if (connectedBox) connectedBox.style.display = 'none';
    if (loadingEl) loadingEl.style.display = 'flex';
    if (loadingTextEl) loadingTextEl.textContent = '🔄 Desvinculando sesión y generando nuevo código QR...';

    try {
        showToast('🔄 Generando nuevo código QR de WhatsApp...');

        // Trigger local/serverless logout, cloud state clear, and cloud outbox reset simultaneously in parallel
        const [logoutSettled] = await Promise.allSettled([
            callLocalWhatsAppApi('logout', { method: 'POST' }, 8500),
            writeCloudWhatsAppState({
                status: 'connecting',
                qrDataUrl: null,
                userPhone: null,
                userName: null,
                heartbeatAt: Date.now()
            }),
            (async () => {
                const outbox = await readCloudWhatsAppOutbox();
                outbox.resetRequest = {
                    id: `reset_${Date.now()}`,
                    status: 'pending',
                    requestedAt: Date.now()
                };
                await writeCloudWhatsAppOutbox(outbox);
            })()
        ]);

        const logoutRes = logoutSettled.status === 'fulfilled' ? logoutSettled.value : null;
        if (logoutRes && logoutRes.ok && logoutRes.data && logoutRes.data.qrDataUrl) {
            waResettingUntil = 0;
            waEngineStatus = 'qr';
            if (loadingEl) loadingEl.style.display = 'none';
            if (connectedBox) connectedBox.style.display = 'none';
            if (qrBox) qrBox.style.display = 'flex';
            if (qrImg) qrImg.src = logoutRes.data.qrDataUrl;
            updateWhatsAppStatusBadge();
            if (logoutRes.data.mode === 'serverless') {
                ensureCloudPairingListener();
            }
            return;
        }

        setTimeout(() => fetchWhatsAppEngineStatus(), 800);
        setTimeout(() => fetchWhatsAppEngineStatus(), 1900);
        setTimeout(() => fetchWhatsAppEngineStatus(), 3300);
        setTimeout(() => fetchWhatsAppEngineStatus(), 5000);
    } catch (e) {
        showToast('Reintentando generar código QR...');
    }
};

window.logoutWhatsAppEngine = async function () {
    await resetWhatsAppQr();
};

window.updateWhatsAppStatusBadge = function () {
    const wa = getWhatsAppSettings();
    const activePhoneCount = (wa.recipients || []).filter(r => r.enabled && r.phone && r.phone.trim()).length;
    const isConnected = waEngineStatus === 'connected' && activePhoneCount > 0;
    const labelText = waEngineStatus === 'connected'
        ? `WhatsApp Activo (${activePhoneCount})`
        : 'Vincular WhatsApp';

    document.querySelectorAll('.whatsapp-status-dot').forEach(dot => {
        dot.className = 'whatsapp-status-dot cloud-status-dot ' + (isConnected ? 'connected' : 'offline');
    });
    document.querySelectorAll('.whatsapp-status-text').forEach(label => {
        label.textContent = labelText;
    });
};

window.openWhatsAppModal = function () {
    const modal = document.getElementById('modal-whatsapp-config');
    if (!modal) return;

    const wa = getWhatsAppSettings();
    const r1 = wa.recipients[0] || { enabled: true, name: 'Principal', phone: '+5491166123434' };
    const r2 = wa.recipients[1] || { enabled: true, name: 'Destinatario 2', phone: '' };

    const chkOrders = document.getElementById('wa-notify-orders');
    const chkCosts = document.getElementById('wa-notify-costs');
    const chkDreq = document.getElementById('wa-notify-dreq');
    if (chkOrders) chkOrders.checked = wa.notifyOnNewOrder !== false;
    if (chkCosts) chkCosts.checked = wa.notifyOnNewCost !== false;
    if (chkDreq) chkDreq.checked = wa.notifyOnDesignRequest !== false;

    const r1En = document.getElementById('wa-rec1-enabled');
    const r1Name = document.getElementById('wa-rec1-name');
    const r1Phone = document.getElementById('wa-rec1-phone');
    if (r1En) r1En.checked = r1.enabled !== false;
    if (r1Name) r1Name.value = r1.name || 'Principal';
    if (r1Phone) r1Phone.value = r1.phone || '+5491166123434';

    const r2En = document.getElementById('wa-rec2-enabled');
    const r2Name = document.getElementById('wa-rec2-name');
    const r2Phone = document.getElementById('wa-rec2-phone');
    if (r2En) r2En.checked = r2.enabled !== false;
    if (r2Name) r2Name.value = r2.name || '';
    if (r2Phone) r2Phone.value = r2.phone || '';

    const modeEl = document.getElementById('wa-engine-mode');
    const urlEl = document.getElementById('wa-custom-server-url');
    const healEl = document.getElementById('wa-auto-heal');
    if (modeEl) modeEl.value = wa.engineMode || 'auto';
    if (urlEl) urlEl.value = wa.customServerUrl || '';
    if (healEl) healEl.checked = wa.autoHeal !== false;

    const feedback = document.getElementById('wa-config-feedback');
    if (feedback) feedback.textContent = '';

    modal.classList.add('active');
    fetchWhatsAppEngineStatus();

    clearInterval(waStatusPollTimer);
    waStatusPollTimer = setInterval(() => {
        if (!modal.classList.contains('active')) {
            clearInterval(waStatusPollTimer);
            return;
        }
        fetchWhatsAppEngineStatus();
    }, 2500);
};

window.closeWhatsAppModal = function () {
    const modal = document.getElementById('modal-whatsapp-config');
    if (modal) modal.classList.remove('active');
    clearInterval(waStatusPollTimer);
};

function readWhatsAppModalInputs() {
    return {
        notifyOnNewOrder: document.getElementById('wa-notify-orders')?.checked !== false,
        notifyOnNewCost: document.getElementById('wa-notify-costs')?.checked !== false,
        notifyOnDesignRequest: document.getElementById('wa-notify-dreq')?.checked !== false,
        engineMode: document.getElementById('wa-engine-mode')?.value || 'auto',
        customServerUrl: (document.getElementById('wa-custom-server-url')?.value || '').trim(),
        autoHeal: document.getElementById('wa-auto-heal')?.checked !== false,
        recipients: [
            {
                enabled: document.getElementById('wa-rec1-enabled')?.checked !== false,
                name: (document.getElementById('wa-rec1-name')?.value || 'Principal').trim(),
                phone: cleanWhatsAppPhone((document.getElementById('wa-rec1-phone')?.value || '').trim())
            },
            {
                enabled: document.getElementById('wa-rec2-enabled')?.checked !== false,
                name: (document.getElementById('wa-rec2-name')?.value || 'Destinatario 2').trim(),
                phone: cleanWhatsAppPhone((document.getElementById('wa-rec2-phone')?.value || '').trim())
            }
        ]
    };
}

window.saveWhatsAppConfig = async function () {
    const newConfig = readWhatsAppModalInputs();
    appState.whatsappSettings = newConfig;
    try {
        localStorage.setItem('jf3d_whatsapp_settings', JSON.stringify(newConfig));
    } catch (e) { }

    saveStateToStorage();
    updateWhatsAppStatusBadge();
    closeWhatsAppModal();

    const activeCount = newConfig.recipients.filter(r => r.enabled && r.phone).length;
    showToast(`✅ Configuración guardada (${activeCount} número(s) de destino)`);
};

function cleanWhatsAppPhone(rawPhone) {
    if (!rawPhone) return '';
    let digits = rawPhone.replace(/[^0-9]/g, '');
    if (!digits) return '';
    if (digits.length === 10) {
        digits = '549' + digits;
    } else if (digits.length === 11 && digits.startsWith('0')) {
        digits = '549' + digits.substring(1);
    } else if (digits.length === 12 && digits.startsWith('54') && !digits.startsWith('549')) {
        digits = '549' + digits.substring(2);
    }
    return `+${digits}`;
}

window.testWhatsAppRecipient = async function (slotNumber) {
    const currentInputs = readWhatsAppModalInputs();
    const rec = currentInputs.recipients[slotNumber - 1];
    const feedback = document.getElementById('wa-config-feedback');

    if (!rec || !rec.phone) {
        alert(`Por favor, ingresa primero el número de WhatsApp del Destinatario #${slotNumber} (ej. 1166123434).`);
        return;
    }

    const phoneInputEl = document.getElementById(`wa-rec${slotNumber}-phone`);
    if (phoneInputEl) phoneInputEl.value = rec.phone;

    const testMessage = [
        `✅ *PRUEBA DE ALERTA - JF 3D Studio*`,
        `━━━━━━━━━━━━━━━━━━`,
        `Hola *${rec.name || ('Destinatario #' + slotNumber)}*, el envío automático de alertas para *Pedidos Nuevos* y *Costos* ya está funcionando en segundo plano hacia tu número (${rec.phone}).`
    ].join('\n');

    if (feedback) {
        feedback.style.color = '#25D366';
        feedback.textContent = `⏳ Enviando mensaje en segundo plano a ${rec.phone}...`;
    }

    try {
        const result = await dispatchWhatsAppMessage([rec.phone], testMessage);
        const data = result.data || {};

        if (result.ok) {
            if (feedback) {
                feedback.style.color = '#25D366';
                feedback.textContent = `✅ ¡Mensaje enviado a ${rec.phone}! Revisa tu WhatsApp.`;
            }
            showToast(`📲 Mensaje enviado a ${rec.phone}`);
        } else {
            if (feedback) {
                feedback.style.color = '#f59e0b';
                feedback.textContent = `⚠️ ${data.error || 'Escanea primero el código QR de arriba para vincular el motor.'}`;
            }
            fetchWhatsAppEngineStatus();
        }
    } catch (err) {
        if (feedback) {
            feedback.style.color = 'var(--danger)';
            feedback.textContent = `❌ Error al enviar el mensaje de prueba.`;
        }
    }
};

window.sendWhatsAppNotificationToRecipients = async function (messageText, options = {}) {
    const wa = getWhatsAppSettings();
    const activePhones = (wa.recipients || [])
        .filter(r => r.enabled && r.phone && r.phone.trim())
        .map(r => cleanWhatsAppPhone(r.phone))
        .filter(Boolean);

    if (activePhones.length === 0) return false;

    try {
        const result = await dispatchWhatsAppMessage(activePhones, messageText, options.imageDataUrl || null);
        const data = result.data || {};

        if (result.ok) {
            if (!options.silentToast) {
                const count = (data.sent && data.sent.length) ? data.sent.length : activePhones.length;
                showToast(`📲 WhatsApp enviado automáticamente a ${count} número(s)`);
            }
            return true;
        }

        if (data && data.needsQr) {
            showToast(`📱 Escanea el QR por única vez para activar el envío automático de WhatsApp`);
            openWhatsAppModal();
            return false;
        }
    } catch (err) {
        console.warn('Error enviando WhatsApp en segundo plano:', err);
    }

    return false;
};

setTimeout(() => {
    if (typeof fetchWhatsAppEngineStatus === 'function') fetchWhatsAppEngineStatus();
}, 1000);

function formatDateDisplay(rawDate) {
    if (!rawDate) return 'Sin fecha';
    const parts = String(rawDate).split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return rawDate;
}

function findOrderProductImage(order) {
    if (!order) return null;
    const internalList = appState.internalProducts || [];
    if (Array.isArray(order.items)) {
        for (const it of order.items) {
            const match = internalList.find(p => p.title && it.title && p.title.trim().toLowerCase() === it.title.trim().toLowerCase() && p.imageSrc);
            if (match && match.imageSrc) return match.imageSrc;
        }
    }
    if (Array.isArray(order.products)) {
        for (const rawTitle of order.products) {
            const cleanTitle = String(rawTitle || '').replace(/^\d+x\s*/, '').trim().toLowerCase();
            const match = internalList.find(p => p.title && p.title.trim().toLowerCase() === cleanTitle && p.imageSrc);
            if (match && match.imageSrc) return match.imageSrc;
        }
    }
    return null;
}

function buildOrderWhatsAppMessage(order) {
    const productsList = Array.isArray(order.products) ? order.products.join(', ') : (order.products || 'Sin especificar');
    const persText = typeof getOrderPersonalizationText === 'function' ? getOrderPersonalizationText(order) : (order.personalization || order.customProduct || '');
    const showPersLine = persText && !productsList.toLowerCase().includes(persText.toLowerCase());
    const qty = Number(order.quantity || 1);
    const finalPrice = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const orderDateStr = formatDateDisplay(order.orderDate || order.date);
    const deliveryDateStr = formatDateDisplay(order.deliveryDate || order.date);

    return [
        `📦 *NUEVO PEDIDO - JF 3D Studio*`,
        `━━━━━━━━━━━━━━━━━━`,
        `👤 *Cliente:* ${order.clientName}`,
        `📋 *Productos:* ${productsList}`,
        showPersLine ? `🎨 *Personalización / Detalles:* ${persText}` : null,
        `🔢 *Cantidad Total:* ${qty} u.`,
        `💰 *Valor a Cobrar:* $ ${finalPrice.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `💳 *Estado Pago:* ${order.payment || 'Pendiente'}`,
        `🖨️ *Estado:* ${order.status || 'En Cola'}`,
        `📅 *Fecha Pedido:* ${orderDateStr}`,
        `🚚 *Entrega Prometida:* ${deliveryDateStr}`
    ].filter(Boolean).join('\n');
}

function buildCostWhatsAppMessage(prod, isUpdate = false) {
    let spoolName = 'Bobina General';
    if (prod.spoolId && prod.spoolId !== 'default_12000_1000') {
        const spool = (appState.inventory || []).find(s => s.id === prod.spoolId);
        if (spool) spoolName = `${spool.brand} ${spool.material} (${spool.color})`;
    }
    const weight = Number(prod.weightGrams || 0);
    const hours = Number(prod.hours || 0);
    const netCost = Number(prod.netCost || 0);
    const markup = Number(prod.markupPercent || 0);
    const suggested = Number(prod.suggestedPrice || 0);

    return [
        `🧮 *${isUpdate ? 'COSTO ACTUALIZADO' : 'NUEVO COSTO CALCULADO'} - JF 3D Studio*`,
        `━━━━━━━━━━━━━━━━━━`,
        `🏷️ *Producto:* ${prod.title || 'Cotización Rápida'}`,
        `⚖️ *Peso:* ${weight.toFixed(0)} g | ⏱️ *Tiempo:* ${hours.toFixed(1)} hs`,
        `🧵 *Filamento:* ${spoolName}`,
        `📊 *Costo Neto Fab.:* $ ${netCost.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `📈 *Margen Ganancia:* ${markup}%`,
        `✅ *PRECIO SUGERIDO:* $ ${suggested.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    ].join('\n');
}

window.notifyNewOrderWhatsApp = function (order) {
    const wa = getWhatsAppSettings();
    if (wa.notifyOnNewOrder === false) return;
    const msg = buildOrderWhatsAppMessage(order);
    const imageDataUrl = findOrderProductImage(order);
    sendWhatsAppNotificationToRecipients(msg, { imageDataUrl });
};

window.notifyNewCostWhatsApp = function (prod, isUpdate = false) {
    const wa = getWhatsAppSettings();
    if (wa.notifyOnNewCost === false) return;
    const msg = buildCostWhatsAppMessage(prod, isUpdate);
    sendWhatsAppNotificationToRecipients(msg, { imageDataUrl: prod.imageSrc || null });
};

window.notifyNewDesignRequestWhatsApp = function (req) {
    const wa = getWhatsAppSettings();
    if (wa.notifyOnDesignRequest === false) return;
    const msg = [
        `🎨 *NUEVA SOLICITUD DE DISEÑO Y COSTEO*`,
        `━━━━━━━━━━━━━━━━━━`,
        `🏷️ *Modelo:* ${req.title}`,
        req.client ? `👤 *Cliente:* ${req.client}` : null,
        req.description ? `📝 *Notas:* ${req.description}` : null,
        `📅 *Fecha:* ${formatDateDisplay(req.date || req.createdAt)}`
    ].filter(Boolean).join('\n');
    sendWhatsAppNotificationToRecipients(msg);
};

window.notifyCurrentCalculationWhatsApp = function () {
    const name = (document.getElementById('calc-prod-name')?.value || '').trim() || 'Cotización Rápida en Calculadora';
    const select = document.getElementById('calc-filament');
    const selectedId = select ? select.value : '';
    let spoolCost = 12000;
    let spoolWeight = 1000;

    if (selectedId && selectedId !== 'default_12000_1000') {
        const spool = (appState.inventory || []).find(s => s.id === selectedId);
        if (spool) {
            spoolCost = spool.cost;
            spoolWeight = spool.weightGrams;
        }
    }

    const weight = parseFloat(document.getElementById('calc-weight')?.value) || 0;
    const hours = parseFloat(document.getElementById('calc-hours')?.value) || 0;
    const errorPercent = parseFloat(document.getElementById('calc-error-margin')?.value) || 0;
    const markup = parseFloat(document.getElementById('calc-markup')?.value) || 0;
    const electricityRate = parseFloat(document.getElementById('calc-electricity')?.value) || 0;
    const depreciationRate = parseFloat(document.getElementById('calc-depreciation')?.value) || 0;

    const materialCost = weight * (spoolCost / spoolWeight);
    const errorMarginCost = materialCost * (errorPercent / 100);
    const electricityCost = hours * electricityRate;
    const depreciationCost = hours * depreciationRate;
    const netCost = materialCost + errorMarginCost + electricityCost + depreciationCost;
    const profitCost = netCost * (markup / 100);
    const suggestedPrice = netCost + profitCost;

    const msg = buildCostWhatsAppMessage({
        title: name,
        weightGrams: weight,
        hours: hours,
        spoolId: selectedId,
        netCost: netCost,
        markupPercent: markup,
        suggestedPrice: suggestedPrice
    });

    sendWhatsAppNotificationToRecipients(msg, {
        manualFallback: true,
        imageDataUrl: currentCalcProductImage || null
    });
};

window.shareOrderWhatsApp = function (orderId) {
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;
    const msg = buildOrderWhatsAppMessage(order);
    const imageDataUrl = findOrderProductImage(order);
    sendWhatsAppNotificationToRecipients(msg, { manualFallback: true, imageDataUrl });
};

window.shareInternalProductWhatsApp = function (prodId) {
    const prod = (appState.internalProducts || []).find(p => p.id === prodId);
    if (!prod) return;
    const msg = buildCostWhatsAppMessage(prod, false);
    sendWhatsAppNotificationToRecipients(msg, {
        manualFallback: true,
        imageDataUrl: prod.imageSrc || null
    });
};

// --- INITIALIZE APPLICATION ---
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    if (typeof updateWhatsAppStatusBadge === 'function') updateWhatsAppStatusBadge();

    // Load state asynchronously from IndexedDB
    getDB().then(db => {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get('current_state');
        request.onsuccess = (e) => {
            const savedState = e.target.result;
            if (savedState) {
                // Deep merge state
                appState = {
                    ...appState,
                    ...savedState,
                    products: savedState.products || [],
                    orders: savedState.orders || [],
                    inventory: savedState.inventory || [],
                    internalProducts: savedState.internalProducts || [],
                    imagePool: savedState.imagePool || [],
                    whatsappSettings: savedState.whatsappSettings || appState.whatsappSettings,
                    costSettings: savedState.costSettings || {
                        electricityRate: 15,
                        depreciationRate: 25,
                        errorMarginPercent: 10,
                        markupPercent: 150,
                        spoolId: ''
                    },
                    settings: {
                        ...appState.settings,
                        ...savedState.settings
                    }
                };

                if (typeof updateWhatsAppStatusBadge === 'function') updateWhatsAppStatusBadge();
                syncCostInputsFromState();

                // Apply visual catalog styles
                if (appState.settings.accentColor) document.documentElement.style.setProperty('--catalog-accent', appState.settings.accentColor);
                if (appState.settings.textColor) document.documentElement.style.setProperty('--catalog-text', appState.settings.textColor);
                if (appState.settings.bgColor) document.documentElement.style.setProperty('--catalog-bg', appState.settings.bgColor);

                // Synchronize sidebar form values
                syncSidebarInputsFromState();

                // Render editor list and sheets preview
                renderProductCardsInEditor();
                renderCatalogSheets();

                // Display active sidebar workspace
                elements.panelSetup.style.display = 'none';
                elements.sidebar.style.display = 'flex';

                // Switch to default start page
                switchModule('dashboard');

                // Reveal tabs and statistics
                const navTabs = document.getElementById('nav-tabs');
                const statsView = document.getElementById('stats-view');
                if (navTabs) { navTabs.style.opacity = '1'; navTabs.style.pointerEvents = 'auto'; }
                if (statsView) { statsView.style.opacity = '1'; statsView.style.pointerEvents = 'auto'; }
            } else {
                loadSampleDataIfEmpty();
                switchModule('dashboard');
            }

            // Connect to Supabase in cloud if credentials are saved
            initSupabase();
        };
        request.onerror = () => {
            loadSampleDataIfEmpty();
            switchModule('dashboard');
            initSupabase();
        };
    }).catch(err => {
        console.error('IndexedDB load error:', err);
        loadSampleDataIfEmpty();
        switchModule('dashboard');
        initSupabase();
    });
});

// Setup event listeners for UI interactions
function setupEventListeners() {
    // Setup file drag and drop
    if (elements.dropZone) {
        elements.dropZone.addEventListener('click', () => elements.fileInput.click());
        elements.fileInput.addEventListener('change', handleFileSelect);
        elements.dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            elements.dropZone.classList.add('dragover');
        });
        elements.dropZone.addEventListener('dragleave', () => elements.dropZone.classList.remove('dragover'));
        elements.dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            elements.dropZone.classList.remove('dragover');
            if (e.dataTransfer.files.length > 0) {
                processDocxFile(e.dataTransfer.files[0]);
            }
        });
    }

    // Tabs Navigation (within Catalog Creator section)
    if (elements.tabEditor) elements.tabEditor.addEventListener('click', () => switchTab('editor'));
    if (elements.tabPreview) elements.tabPreview.addEventListener('click', () => switchTab('preview'));
    if (elements.tabRaw) elements.tabRaw.addEventListener('click', () => switchTab('raw'));

    // Config Input Binding (Catalog Sidebar panel)
    bindSettingsInput(elements.inputBrandName, 'brandName');
    bindSettingsInput(elements.inputBrandContact, 'brandContact');
    bindSettingsInput(elements.inputCatalogTitle, 'catalogTitle');
    bindSettingsInput(elements.inputCatalogSubtitle, 'catalogSubtitle');
    bindSettingsInput(elements.inputBackTitle, 'backTitle');
    bindSettingsInput(elements.inputBackSubtitle, 'backSubtitle');
    bindSettingsInput(elements.inputAccentColor, 'accentColor', true);
    bindSettingsInput(elements.inputTextColor, 'textColor', true);
    bindSettingsInput(elements.inputBgColor, 'bgColor', true);

    if (elements.inputProductsPerPage) {
        elements.inputProductsPerPage.addEventListener('change', (e) => {
            appState.settings.productsPerPage = parseInt(e.target.value) || 4;
            updatePreviewAndStats();
        });
    }

    if (elements.checkboxShowCover) {
        elements.checkboxShowCover.addEventListener('change', (e) => {
            appState.settings.showCover = e.target.checked;
            updatePreviewAndStats();
        });
    }

    if (elements.checkboxShowBack) {
        elements.checkboxShowBack.addEventListener('change', (e) => {
            appState.settings.showBack = e.target.checked;
            updatePreviewAndStats();
        });
    }

    // Logo Upload
    if (elements.logoUpload) {
        elements.logoUpload.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (event) => {
                    appState.settings.logoImg = event.target.result;
                    updatePreviewAndStats();
                };
                reader.readAsDataURL(file);
            }
        });
    }

    // Cover Upload
    if (elements.coverUpload) {
        elements.coverUpload.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (event) => {
                    appState.settings.coverImg = event.target.result;
                    updatePreviewAndStats();
                };
                reader.readAsDataURL(file);
            }
        });
    }

    // Cover Image selection from extracted pool
    if (elements.btnSelectCoverPool) {
        elements.btnSelectCoverPool.addEventListener('click', () => {
            openImageSelector('COVER');
        });
    }

    // Use Logo as Cover Image quick action
    if (elements.btnUseLogoCover) {
        elements.btnUseLogoCover.addEventListener('click', () => {
            if (appState.settings.logoImg) {
                appState.settings.coverImg = appState.settings.logoImg;
                updatePreviewAndStats();
            } else {
                alert('Por favor, primero sube el Logo de tu empresa en la sección "Identidad Corporativa".');
            }
        });
    }

    // Theme selector buttons
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');

            const theme = e.currentTarget.dataset.theme;
            appState.settings.theme = theme;

            // Adjust default products-per-page based on theme for optical density
            if (theme === 'luxury') {
                appState.settings.productsPerPage = 2;
            } else if (theme === 'industrial') {
                appState.settings.productsPerPage = 6;
            } else {
                appState.settings.productsPerPage = 4;
            }

            if (elements.inputProductsPerPage) {
                elements.inputProductsPerPage.value = appState.settings.productsPerPage;
            }

            updatePreviewAndStats();
        });
    });

    // Margin selector buttons
    document.querySelectorAll('[data-margin]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('[data-margin]').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            appState.settings.margins = e.currentTarget.dataset.margin;
            updatePreviewAndStats();
        });
    });

    // Add Product Button
    if (elements.btnAddProduct) {
        elements.btnAddProduct.addEventListener('click', addNewProduct);
    }

    // Print Button
    if (elements.btnPrint) {
        elements.btnPrint.addEventListener('click', () => {
            window.print();
        });
    }

    // Reset Button
    if (elements.btnReset) {
        elements.btnReset.addEventListener('click', () => {
            if (confirm('¿Estás seguro de que deseas restablecer el catálogo? Se perderán todos tus cambios.')) {
                resetToSetupState();
            }
        });
    }

    // Modal Close
    if (elements.modalClose) {
        elements.modalClose.addEventListener('click', () => {
            elements.modalImageSelect.classList.remove('active');
        });
    }
}

// Bind standard input changes to State and refresh UI
function bindSettingsInput(inputElement, stateKey, isColor = false) {
    if (!inputElement) return;
    inputElement.addEventListener('input', (e) => {
        appState.settings[stateKey] = e.target.value;
        if (isColor) {
            document.documentElement.style.setProperty(`--catalog-${stateKey.replace('Color', '')}`, e.target.value);
        }
        updatePreviewAndStats();
    });
}

// --- FILE SELECTION & DOCX CONVERSION ---
function handleFileSelect(e) {
    if (e.target.files.length > 0) {
        processDocxFile(e.target.files[0]);
    }
}

function processDocxFile(file) {
    if (!file.name.endsWith('.docx')) {
        alert('Por favor, selecciona un archivo válido con extensión .docx (Word).');
        return;
    }

    showLoading('Leyendo archivo de Word...');

    const reader = new FileReader();
    reader.onload = function (event) {
        const arrayBuffer = event.target.result;

        showLoading('Convirtiendo contenido del documento...');

        // Use Mammoth.js to convert docx to clean HTML
        mammoth.convertToHtml({ arrayBuffer: arrayBuffer })
            .then(result => {
                const htmlContent = result.value;
                const messages = result.messages;

                if (messages.length > 0) {
                    console.log('Mammoth messages:', messages);
                }

                showLoading('Extrayendo productos e imágenes...');

                // Store raw HTML in the preview tab
                if (elements.rawContent) {
                    elements.rawContent.innerHTML = htmlContent;
                }

                // Parse products from Mammoth HTML
                parseProductsFromHtml(htmlContent);

                hideLoading();

                // Transition layout
                elements.panelSetup.style.display = 'none';
                elements.sidebar.style.display = 'flex';
                switchTab('preview'); // Open preview tab first to show results

                // Explicitly show navigation tabs and stats
                const navTabs = document.getElementById('nav-tabs');
                const statsView = document.getElementById('stats-view');
                if (navTabs) { navTabs.style.opacity = '1'; navTabs.style.pointerEvents = 'auto'; }
                if (statsView) { statsView.style.opacity = '1'; statsView.style.pointerEvents = 'auto'; }
            })
            .catch(err => {
                console.error(err);
                hideLoading();
                alert('Error al convertir el archivo: ' + err.message);
            });
    };

    reader.onerror = function () {
        hideLoading();
        alert('Error al leer el archivo físico.');
    };

    reader.readAsArrayBuffer(file);
}

// --- SMART DOCX HEURISTIC PARSER ---
function parseProductsFromHtml(htmlString) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlString;

    let detectedProducts = [];
    let extractedImages = [];

    // 1. Gather all base64 images from the document first to populate the image pool
    const docImages = tempDiv.querySelectorAll('img');
    docImages.forEach((img, idx) => {
        if (img.src && img.src.startsWith('data:')) {
            extractedImages.push({
                id: `pool_img_${idx}`,
                src: img.src
            });
        }
    });

    appState.imagePool = extractedImages;

    // Set default Cover Image if we found any images
    if (extractedImages.length > 0) {
        appState.settings.coverImg = extractedImages[0].src;
    }

    // Heuristic A: Look for table layouts (highly common in structured catalogs)
    const tables = tempDiv.querySelectorAll('table');
    if (tables.length > 0) {
        console.log(`Found ${tables.length} tables. Attempting structured parsing...`);

        tables.forEach((table, tableIdx) => {
            const rows = table.querySelectorAll('tr');

            rows.forEach((row, rowIdx) => {
                const cells = row.querySelectorAll('td');
                if (cells.length === 0) return;

                // Check if row contains cell with image and cell with text
                let cellImage = null;
                let cellTextChunks = [];
                let cellPrices = [];

                cells.forEach(cell => {
                    const img = cell.querySelector('img');
                    if (img && img.src && img.src.startsWith('data:')) {
                        cellImage = img.src;
                    }

                    const text = cell.innerText || cell.textContent || '';
                    const cleanText = text.trim();
                    if (cleanText) {
                        cellTextChunks.push(cleanText);

                        // Heuristic for finding prices inside cell text
                        const priceRegex = /(?:\$|usd|usd\s*|\$\s*)\s*(\d+(?:[\.,]\d+)*)/gi;
                        let match;
                        while ((match = priceRegex.exec(cleanText)) !== null) {
                            cellPrices.push(match[0]);
                        }
                    }
                });

                // If this row has content (either text & image, or text & price)
                if (cellTextChunks.length > 0) {
                    // Try to compile a candidate product
                    let fullText = cellTextChunks.join('\n');
                    let lines = fullText.split('\n').map(l => l.trim()).filter(l => l.length > 0);

                    if (lines.length > 0) {
                        let title = lines[0];
                        // Remove price from title if it got caught there
                        if (cellPrices.length > 0) {
                            title = title.replace(cellPrices[0], '').trim();
                        }

                        let price = cellPrices.length > 0 ? cellPrices[0] : "";
                        let description = lines.slice(1).join(', ');

                        // Clean up description if price is in it
                        if (price && description.includes(price)) {
                            description = description.replace(price, '').replace(/,\s*,/g, ',').trim();
                        }

                        // Limit description length if too long
                        if (description.length > 150) {
                            description = description.substring(0, 147) + '...';
                        }

                        // Avoid duplicates or parsing header columns (like "Imagen", "Nombre", "Precio")
                        const isHeader = /nombre|producto|precio|descripción|imagen/i.test(title);

                        if (!isHeader && (title.length > 2 || cellImage)) {
                            detectedProducts.push({
                                id: `prod_${tableIdx}_${rowIdx}`,
                                title: title || `Producto sin Nombre #${rowIdx}`,
                                description: description || "Sin descripción disponible.",
                                price: price || "$ Consultar",
                                category: "General",
                                imageSrc: cellImage || ""
                            });
                        }
                    }
                }
            });
        });
    }

    // Heuristic B: Parsing paragraphs sequentially (if no tables were found or tables yielded very few items)
    if (detectedProducts.length < 3) {
        console.log("Tables did not provide enough data. Parsing paragraphs sequentially...");
        detectedProducts = []; // Reset table results to avoid duplicates

        let currentItem = { title: '', description: '', price: '', imageSrc: '', category: 'General' };
        let index = 0;

        // Scan elements of the div
        const children = Array.from(tempDiv.children);
        children.forEach(el => {
            const tagName = el.tagName.toLowerCase();
            const text = (el.textContent || el.innerText || '').trim();

            // Check for images
            const img = el.querySelector('img') || (tagName === 'img' ? el : null);
            if (img && img.src && img.src.startsWith('data:')) {
                if (currentItem.title || currentItem.imageSrc) {
                    currentItem.id = `prod_seq_${index++}`;
                    detectedProducts.push({ ...currentItem });
                    currentItem = { title: '', description: '', price: '', imageSrc: '', category: 'General' };
                }
                currentItem.imageSrc = img.src;
                return;
            }

            if (!text) return;

            // Heuristic for finding prices
            const priceRegex = /(?:\$|usd|usd\s*|\$\s*)\s*(\d+(?:[\.,]\d+)*)/i;
            const priceMatch = text.match(priceRegex);

            if (priceMatch) {
                currentItem.price = priceMatch[0];
                let remainingText = text.replace(priceMatch[0], '').trim();
                if (remainingText) {
                    if (!currentItem.title) {
                        currentItem.title = remainingText;
                    } else {
                        currentItem.description = (currentItem.description ? currentItem.description + " " : "") + remainingText;
                    }
                }
            } else if (tagName.startsWith('h')) {
                // Headers are treated as brand new product titles
                if (currentItem.title || currentItem.imageSrc) {
                    currentItem.id = `prod_seq_${index++}`;
                    detectedProducts.push({ ...currentItem });
                    currentItem = { title: '', description: '', price: '', imageSrc: '', category: 'General' };
                }
                currentItem.title = text;
            } else {
                // Normal paragraph text
                if (!currentItem.title) {
                    if (text.length < 50 && !/página|page|catalogo/i.test(text)) {
                        currentItem.title = text;
                    } else {
                        currentItem.description = text;
                    }
                } else {
                    currentItem.description = (currentItem.description ? currentItem.description + " " : "") + text;
                }
            }

            if (currentItem.description && currentItem.description.length > 200) {
                currentItem.description = currentItem.description.substring(0, 197) + '...';
            }

            // Auto commit if we have Title, Description, and Price
            if (currentItem.title && currentItem.price && currentItem.imageSrc) {
                currentItem.id = `prod_seq_${index++}`;
                detectedProducts.push({ ...currentItem });
                currentItem = { title: '', description: '', price: '', imageSrc: '', category: 'General' };
            }
        });

        // Push last item if outstanding
        if (currentItem.title || currentItem.imageSrc) {
            currentItem.id = `prod_seq_${index++}`;
            detectedProducts.push({ ...currentItem });
        }
    }

    // Clean up empty cards or bad items
    detectedProducts = detectedProducts.filter(p => p.title.length > 0 || p.imageSrc.length > 0);

    // Assign images to imageless products from the pool if available
    detectedProducts.forEach((prod, i) => {
        if (!prod.imageSrc && appState.imagePool.length > 0) {
            prod.imageSrc = appState.imagePool[i % appState.imagePool.length].src;
        }
        if (!prod.price) prod.price = "$ Consultar";
        if (!prod.description) prod.description = "Producto de alta calidad fabricado con tecnología de impresión 3D.";
    });

    appState.products = detectedProducts;

    // Populate UI
    renderProductCardsInEditor();
    updatePreviewAndStats();
}

// --- SWITCH VISUAL TABS (Within Catalog Creator Section) ---
function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));

    const activeBtn = document.getElementById(`tab-${tabName}`);
    if (activeBtn) activeBtn.classList.add('active');

    elements.panelEditor.classList.remove('active');
    elements.panelPreview.classList.remove('active');
    elements.panelRaw.classList.remove('active');

    if (tabName === 'editor') elements.panelEditor.classList.add('active');
    if (tabName === 'preview') elements.panelPreview.classList.add('active');
    if (tabName === 'raw') elements.panelRaw.classList.add('active');
}

// --- RENDER DYNAMIC EDITOR GRID (Within Catalog Creator Section - Public Digital Catalog) ---
function renderProductCardsInEditor() {
    if (!elements.productGrid) return;
    elements.productGrid.innerHTML = '';

    if (appState.products.length === 0) {
        elements.productGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-secondary);">No hay productos en tu catálogo digital. Añade uno nuevo, publica uno calculado o carga un documento de Word.</div>';
        return;
    }

    appState.products.forEach((prod) => {
        const card = document.createElement('div');
        card.className = 'product-card animate-fade';
        card.dataset.id = prod.id;

        let imgContent = `
            <div class="product-card-img-placeholder">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
                </svg>
                <span>Añadir Imagen</span>
            </div>
        `;

        if (prod.imageSrc) {
            imgContent = `<img src="${prod.imageSrc}" alt="${prod.title}">`;
        }

        card.innerHTML = `
            <button class="product-card-delete" onclick="deleteProduct('${prod.id}')" title="Eliminar Producto">×</button>
            <div class="product-card-img-container" onclick="openImageSelector('${prod.id}')">
                ${imgContent}
                <div class="img-change-badge">Cambiar Imagen</div>
            </div>
            <div class="product-card-fields">
                <div class="form-group">
                    <label>Título del Producto</label>
                    <input type="text" value="${prod.title}" oninput="updateProductField('${prod.id}', 'title', this.value)">
                </div>
                <div class="row-2">
                    <div class="form-group">
                        <label>Categoría / Etiqueta</label>
                        <input type="text" value="${prod.category || 'General'}" oninput="updateProductField('${prod.id}', 'category', this.value)">
                    </div>
                    <div class="form-group">
                        <label>Precio</label>
                        <input type="text" value="${prod.price}" oninput="updateProductField('${prod.id}', 'price', this.value)">
                    </div>
                </div>
                <div class="form-group">
                    <label>Descripción Corta</label>
                    <textarea rows="2" oninput="updateProductField('${prod.id}', 'description', this.value)">${prod.description}</textarea>
                </div>
            </div>
        `;

        elements.productGrid.appendChild(card);
    });
}

// Update single field of product in state and preview
window.updateProductField = function (id, field, value) {
    const prod = appState.products.find(p => p.id === id);
    if (prod) {
        prod[field] = value;
        updatePreviewAndStats();
        if (typeof pushPublicProductToCloud === 'function') pushPublicProductToCloud(prod);
    }
};

// Delete product card
window.deleteProduct = function (id) {
    appState.products = appState.products.filter(p => p.id !== id);
    renderProductCardsInEditor();
    updatePreviewAndStats();
    if (typeof deletePublicProductFromCloud === 'function') deletePublicProductFromCloud(id);
};

// Add empty product card
function addNewProduct() {
    const newId = `prod_new_${Date.now()}`;
    const newProd = {
        id: newId,
        title: "Nuevo Producto",
        description: "Descripción de tu nuevo e increíble producto de impresión 3D.",
        price: "$ 0.00",
        category: "Impresión",
        imageSrc: appState.imagePool.length > 0 ? appState.imagePool[0].src : ""
    };

    appState.products.push(newProd);
    renderProductCardsInEditor();
    updatePreviewAndStats();
    if (typeof pushPublicProductToCloud === 'function') pushPublicProductToCloud(newProd);

    switchTab('editor');

    setTimeout(() => {
        const cards = elements.productGrid.querySelectorAll('.product-card');
        if (cards.length > 0) {
            cards[cards.length - 1].scrollIntoView({ behavior: 'smooth' });
        }
    }, 100);
}

// --- IMAGE POOL SELECTOR FOR PRODUCTS ---
window.openImageSelector = function (productId) {
    appState.selectedProductForImgChange = productId;

    if (!elements.imagePoolGrid) return;
    elements.imagePoolGrid.innerHTML = '';

    if (appState.imagePool.length === 0) {
        elements.imagePoolGrid.innerHTML = `
            <div style="grid-column: 1/-1; text-align: center; padding: 20px; color: var(--text-secondary);">
                No se encontraron imágenes en el documento de Word original.<br>
                Puedes usar el botón de subir abajo para añadir nuevas.
            </div>
        `;
    } else {
        // Render extracted pool images
        appState.imagePool.forEach(img => {
            const item = document.createElement('div');
            item.className = 'pool-img-item';

            // Check selections (both public and internal catalog image targets are supported)
            const activeProduct = appState.products.find(p => p.id === productId) || (appState.internalProducts && appState.internalProducts.find(p => p.id === productId));
            const isSelected = productId === 'COVER' ? (appState.settings.coverImg === img.src) : (activeProduct && activeProduct.imageSrc === img.src);
            if (isSelected) {
                item.classList.add('selected');
            }

            item.innerHTML = `<img src="${img.src}">`;
            item.addEventListener('click', () => selectImageFromPool(img.src));
            elements.imagePoolGrid.appendChild(item);
        });
    }

    // Add local upload action inside modal for extra convenience
    const uploadItem = document.createElement('div');
    uploadItem.className = 'pool-img-item';
    uploadItem.style.borderStyle = 'dashed';
    uploadItem.style.display = 'flex';
    uploadItem.style.flexDirection = 'column';
    uploadItem.style.gap = '4px';
    uploadItem.style.fontSize = '10px';
    uploadItem.style.color = 'var(--text-secondary)';

    uploadItem.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" style="width: 20px; height: 20px;">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
        </svg>
        <span>Subir</span>
        <input type="file" id="modal-img-upload" accept="image/*" style="display:none">
    `;

    uploadItem.addEventListener('click', () => {
        uploadItem.querySelector('input').click();
    });

    uploadItem.querySelector('input').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
                const newImgSrc = event.target.result;
                appState.imagePool.push({
                    id: `pool_uploaded_${Date.now()}`,
                    src: newImgSrc
                });
                selectImageFromPool(newImgSrc);
            };
            reader.readAsDataURL(file);
        }
    });

    elements.imagePoolGrid.appendChild(uploadItem);
    elements.modalImageSelect.classList.add('active');
};

function selectImageFromPool(imgSrc) {
    const prodId = appState.selectedProductForImgChange;
    if (prodId === 'COVER') {
        appState.settings.coverImg = imgSrc;
        updatePreviewAndStats();
    } else if (prodId) {
        // First look inside public products
        let prod = appState.products.find(p => p.id === prodId);
        if (prod) {
            prod.imageSrc = imgSrc;
            renderProductCardsInEditor();
            updatePreviewAndStats();
        } else if (appState.internalProducts) {
            // Otherwise look inside internal products
            prod = appState.internalProducts.find(p => p.id === prodId);
            if (prod) {
                prod.imageSrc = imgSrc;
                renderInternalProductTable();
                saveStateToStorage();
            }
        }
    }
    elements.modalImageSelect.classList.remove('active');
}

// --- RENDER DYNAMIC A4 SHEETS & PAGE BUDGETING ---
function renderCatalogSheets() {
    if (!elements.previewSheets) return;
    elements.previewSheets.innerHTML = '';

    const sets = appState.settings;
    const itemsPerPage = sets.productsPerPage;

    let totalSheets = 0;

    // 1. Cover Page
    if (sets.showCover) {
        totalSheets++;
        const coverSheet = document.createElement('div');
        coverSheet.className = `a4-sheet theme-${sets.theme} margin-${sets.margins}`;
        coverSheet.style.setProperty('--catalog-accent', sets.accentColor || '#4f46e5');
        coverSheet.style.setProperty('--catalog-text', sets.textColor || '#1f2937');
        coverSheet.style.setProperty('--catalog-bg', sets.bgColor || '#ffffff');

        let coverImgHtml = '';
        if (sets.coverImg) {
            coverImgHtml = `<div class="cover-img-wrapper"><img src="${sets.coverImg}" alt="Cover Image"></div>`;
        }

        coverSheet.innerHTML = `
            <div class="cover-page">
                <div style="height: 10mm;"></div>
                <div class="cover-mid">
                    <h1 class="cover-title">${sets.catalogTitle}</h1>
                    <div class="cover-divider"></div>
                    <p class="cover-subtitle">${sets.catalogSubtitle}</p>
                    ${coverImgHtml}
                </div>
                <div class="cover-bottom">
                    <span class="brand-name">${sets.brandName}</span>
                    <span>${sets.brandContact}</span>
                </div>
            </div>
        `;

        elements.previewSheets.appendChild(coverSheet);
    }

    // 2. Product Pages
    const productChunks = chunkArray(appState.products, itemsPerPage);

    productChunks.forEach((chunk) => {
        totalSheets++;
        const sheet = document.createElement('div');
        sheet.className = `a4-sheet theme-${sets.theme} margin-${sets.margins}`;
        sheet.style.setProperty('--catalog-accent', sets.accentColor || '#4f46e5');
        sheet.style.setProperty('--catalog-text', sets.textColor || '#1f2937');
        sheet.style.setProperty('--catalog-bg', sets.bgColor || '#ffffff');

        let gridClass = 'grid-modern';
        if (sets.theme === 'luxury') gridClass = 'grid-luxury';
        if (sets.theme === 'industrial') gridClass = 'grid-industrial';

        let logoHeaderHtml = sets.brandName;
        if (sets.logoImg) {
            logoHeaderHtml = `<img src="${sets.logoImg}" class="header-logo" alt="Logo">`;
        }

        let productsHtml = '';
        chunk.forEach(prod => {
            let imgBoxHtml = '';
            if (prod.imageSrc) {
                imgBoxHtml = `<div class="prod-img-box"><img src="${prod.imageSrc}" alt="${prod.title}"></div>`;
            } else {
                imgBoxHtml = `<div class="prod-img-box"><div style="color:#d1d5db;font-size:10px;">Sin Imagen</div></div>`;
            }

            if (sets.theme === 'luxury') {
                productsHtml += `
                    <div class="prod-item">
                        ${imgBoxHtml}
                        <div class="prod-info-box">
                            <span class="prod-tag">${prod.category || 'General'}</span>
                            <h2 class="prod-title">${prod.title}</h2>
                            <p class="prod-desc">${prod.description}</p>
                            <span class="prod-price">${prod.price}</span>
                        </div>
                    </div>
                `;
            } else {
                productsHtml += `
                    <div class="prod-item">
                        ${imgBoxHtml}
                        <span class="prod-tag">${prod.category || 'General'}</span>
                        <h2 class="prod-title">${prod.title}</h2>
                        <p class="prod-desc">${prod.description}</p>
                        <span class="prod-price">${prod.price}</span>
                    </div>
                `;
            }
        });

        sheet.innerHTML = `
            <div class="catalog-header">
                <div class="header-brand">
                    ${logoHeaderHtml}
                </div>
                <div>${sets.catalogTitle}</div>
            </div>
            <div class="catalog-content">
                <div class="${gridClass}">
                    ${productsHtml}
                </div>
            </div>
            <div class="catalog-footer">
                <div>${sets.brandName} - Contacto: ${sets.brandContact.split('|')[0]}</div>
                <div>Página ${totalSheets}</div>
            </div>
        `;

        elements.previewSheets.appendChild(sheet);
    });

    // 3. Back Page
    if (sets.showBack) {
        totalSheets++;
        const backSheet = document.createElement('div');
        backSheet.className = `a4-sheet theme-${sets.theme} margin-${sets.margins}`;
        backSheet.style.setProperty('--catalog-accent', sets.accentColor || '#4f46e5');
        backSheet.style.setProperty('--catalog-text', sets.textColor || '#1f2937');
        backSheet.style.setProperty('--catalog-bg', sets.bgColor || '#ffffff');

        let contactDetailsHtml = `
            <div style="font-size:13px; color:#4b5563; line-height:2; margin-top:20px;">
                <strong>Branding &amp; Contacto</strong><br>
                ${sets.brandName}<br>
                ${sets.brandContact.replace(/\|/g, '<br>')}
            </div>
        `;

        backSheet.innerHTML = `
            <div class="back-page">
                <div class="back-top">
                    <h2>${sets.backTitle || '¡Gracias por elegirnos!'}</h2>
                    <p>${sets.backSubtitle || 'Hacemos realidad tus ideas en 3D'}</p>
                </div>
                <div class="back-mid">
                    <div class="qr-code-placeholder" title="WhatsApp Contact QR">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" stroke="currentColor" fill="none" stroke-width="2" style="width: 80px; height:80px; color:#4b5563;">
                            <path d="M10,10 H30 V30 H10 Z M15,15 H25 V25 H15 Z" fill="currentColor"/>
                            <path d="M70,10 H90 V30 H70 Z M75,15 H85 V25 H75 Z" fill="currentColor"/>
                            <path d="M10,70 H30 V90 H10 Z M15,75 H25 V85 H15 Z" fill="currentColor"/>
                            <path d="M40,10 H50 V30 H40 Z M45,40 H60 V55 H45 Z" fill="currentColor"/>
                            <path d="M70,70 H80 V90 H70 Z M80,60 H90 V70 H80 Z" fill="currentColor"/>
                            <circle cx="50" cy="80" r="3" fill="currentColor"/>
                            <rect x="40" y="65" width="8" height="8" fill="currentColor"/>
                        </svg>
                    </div>
                    ${contactDetailsHtml}
                </div>
                <div class="back-bottom">
                    <span>Impreso mediante el Generador de Catálogos JF 3D</span>
                    <span>Documento optimizado para impresión física o PDF</span>
                </div>
            </div>
        `;

        elements.previewSheets.appendChild(backSheet);
    }

    if (elements.statProducts) elements.statProducts.textContent = appState.products.length;
    if (elements.statPages) elements.statPages.textContent = totalSheets;
}

// Utility to chunk array into pages
function chunkArray(array, size) {
    const chunked = [];
    for (let i = 0; i < array.length; i += size) {
        chunked.push(array.slice(i, i + size));
    }
    return chunked;
}

// --- UTILITY METHODS ---
function updatePreviewAndStats() {
    renderCatalogSheets();
    saveStateToStorage();
}

function showLoading(text) {
    if (elements.loadingOverlay) {
        elements.loadingText.textContent = text;
        elements.loadingOverlay.style.display = 'flex';
    }
}

// Unified Hide Overlay helper
function hideLoading() {
    if (elements.loadingOverlay) {
        elements.loadingOverlay.style.display = 'none';
    }
}

// --- RESET TO SETUP STATE ---
function resetToSetupState() {
    appState.products = [];
    appState.imagePool = [];
    appState.settings.logoImg = "";
    appState.settings.coverImg = "";

    clearStorage();

    if (elements.logoUpload) elements.logoUpload.value = '';
    if (elements.coverUpload) elements.coverUpload.value = '';

    elements.sidebar.style.display = 'none';
    elements.panelSetup.style.display = 'flex';

    const navTabs = document.getElementById('nav-tabs');
    const statsView = document.getElementById('stats-view');
    if (navTabs) { navTabs.style.opacity = '0'; navTabs.style.pointerEvents = 'none'; }
    if (statsView) { statsView.style.opacity = '0'; statsView.style.pointerEvents = 'none'; }

    elements.productGrid.innerHTML = '';
    elements.previewSheets.innerHTML = '';
    elements.rawContent.innerHTML = '';
    elements.fileInput.value = '';
}

// --- SAMPLE DATA LOAD FOR SCREEN PREVIEW & EMPTY TESTING ---
function loadSampleDataIfEmpty() {
    console.log("Initializing default clean system state...");
    appState.inventory = [
        {
            id: 'spool_sample_1',
            brand: 'Printalot',
            material: 'PLA',
            color: 'Negro Mate',
            cost: 14500,
            weightGrams: 1000,
            remainingGrams: 850
        },
        {
            id: 'spool_sample_2',
            brand: 'Grilon3',
            material: 'PLA',
            color: 'Rojo Semáforo',
            cost: 13800,
            weightGrams: 1000,
            remainingGrams: 520
        }
    ];
    appState.orders = [];
    appState.designRequests = [];
    appState.products = [];
    appState.costSettings = {
        electricityRate: 15,
        depreciationRate: 25,
        errorMarginPercent: 10,
        markupPercent: 150,
        spoolId: 'spool_sample_1'
    };
    appState.internalProducts = [
        {
            id: 'prod_sample_1',
            title: 'Maceta Geométrica Mini',
            weightGrams: 45,
            hours: 4.5,
            spoolId: 'spool_sample_1',
            materialCost: 652.50,
            errorMarginPercent: 10,
            errorMarginCost: 65.25,
            electricityRate: 15,
            electricityCost: 67.50,
            depreciationRate: 25,
            depreciationCost: 112.50,
            netCost: 897.75,
            markupPercent: 150,
            profitCost: 1346.63,
            suggestedPrice: 2244.38,
            category: 'Calculado',
            imageSrc: ''
        },
        {
            id: 'prod_sample_2',
            title: 'Soporte Universal Celular',
            weightGrams: 30,
            hours: 3.0,
            spoolId: 'spool_sample_2',
            materialCost: 414.00,
            errorMarginPercent: 10,
            errorMarginCost: 41.40,
            electricityRate: 15,
            electricityCost: 45.00,
            depreciationRate: 25,
            depreciationCost: 75.00,
            netCost: 575.40,
            markupPercent: 150,
            profitCost: 863.10,
            suggestedPrice: 1438.50,
            category: 'Calculado',
            imageSrc: ''
        }
    ];
    saveStateToStorage();
    updateDashboardData();
}

// --- INDEXEDDB STATE PERSISTENCE ---
function saveStateToStorage() {
    getDB().then(db => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        store.put(appState, 'current_state');
    }).catch(err => {
        console.error('IndexedDB save error:', err);
    });
    if (typeof pushSettingsToCloud === 'function') {
        pushSettingsToCloud();
    }
}

function clearStorage() {
    getDB().then(db => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        store.delete('current_state');
    }).catch(err => {
        console.error('IndexedDB clear error:', err);
    });
}

function syncSidebarInputsFromState() {
    const sets = appState.settings;
    if (elements.inputBrandName) elements.inputBrandName.value = sets.brandName || '';
    if (elements.inputBrandContact) elements.inputBrandContact.value = sets.brandContact || '';
    if (elements.inputCatalogTitle) elements.inputCatalogTitle.value = sets.catalogTitle || '';
    if (elements.inputCatalogSubtitle) elements.inputCatalogSubtitle.value = sets.catalogSubtitle || '';
    if (elements.inputBackTitle) elements.inputBackTitle.value = sets.backTitle || '';
    if (elements.inputBackSubtitle) elements.inputBackSubtitle.value = sets.backSubtitle || '';
    if (elements.inputAccentColor) elements.inputAccentColor.value = sets.accentColor || '#4f46e5';
    if (elements.inputTextColor) elements.inputTextColor.value = sets.textColor || '#1f2937';
    if (elements.inputBgColor) elements.inputBgColor.value = sets.bgColor || '#ffffff';
    if (elements.inputProductsPerPage) elements.inputProductsPerPage.value = sets.productsPerPage || 4;
    if (elements.checkboxShowCover) elements.checkboxShowCover.checked = sets.showCover !== false;
    if (elements.checkboxShowBack) elements.checkboxShowBack.checked = sets.showBack !== false;

    document.querySelectorAll('.theme-btn').forEach(btn => {
        if (btn.dataset.theme === sets.theme) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    document.querySelectorAll('[data-margin]').forEach(btn => {
        if (btn.dataset.margin === sets.margins) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

// --- MOBILE "MÁS MÓDULOS" BOTTOM SHEET MENU ---
window.toggleMobileMoreMenu = function () {
    const sheet = document.getElementById('mobile-more-sheet');
    const backdrop = document.getElementById('mobile-more-backdrop');
    if (!sheet || !backdrop) return;
    const isOpen = sheet.classList.contains('active');
    sheet.classList.toggle('active', !isOpen);
    backdrop.classList.toggle('active', !isOpen);
};

window.closeMobileMoreMenu = function () {
    const sheet = document.getElementById('mobile-more-sheet');
    const backdrop = document.getElementById('mobile-more-backdrop');
    if (sheet) sheet.classList.remove('active');
    if (backdrop) backdrop.classList.remove('active');
};

window.switchModuleFromMore = function (moduleName) {
    closeMobileMoreMenu();
    switchModule(moduleName);
};

// --- GLOBAL MULTI-MODULE NAVIGATOR (SPA ROUTING) ---
window.switchModule = function (moduleName) {
    closeMobileMoreMenu();

    // Update desktop sidebar buttons
    document.querySelectorAll('.system-sidebar .nav-item').forEach(btn => {
        btn.classList.remove('active');
    });
    const activeBtn = document.getElementById(`btn-nav-${moduleName}`);
    if (activeBtn) activeBtn.classList.add('active');

    // Update mobile bottom nav buttons (and highlight "Más" if module lives inside drawer)
    document.querySelectorAll('.mobile-bottom-nav .mobile-nav-item').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelectorAll('.mobile-more-tile').forEach(tile => {
        tile.classList.remove('active');
    });
    const activeMobileBtn = document.getElementById(`btn-mob-nav-${moduleName}`);
    if (activeMobileBtn) {
        activeMobileBtn.classList.add('active');
    } else {
        const moreBtn = document.getElementById('btn-mob-nav-more');
        if (moreBtn) moreBtn.classList.add('active');
        const moreTile = document.getElementById(`btn-mob-more-${moduleName}`);
        if (moreTile) moreTile.classList.add('active');
    }

    // Update mobile header current section badge
    const mobileSectionBadge = document.getElementById('mobile-current-section');
    if (mobileSectionBadge) {
        const sectionLabels = {
            'dashboard': '📊 Inicio',
            'orders': '📦 Pedidos',
            'cash': '💰 Caja',
            'design-requests': '🎨 Diseños y Costos',
            'catalog': '📖 Catálogo',
            'calculator': '🧮 Calculadora',
            'inventory': '🧵 Insumos',
            'printers': '🖨️ Impresoras'
        };
        mobileSectionBadge.textContent = sectionLabels[moduleName] || moduleName;
    }

    // Switch active view
    document.querySelectorAll('.module-view').forEach(view => {
        view.classList.remove('active');
    });
    const activeView = document.getElementById(`view-${moduleName}`);
    if (activeView) activeView.classList.add('active');

    // Smooth scroll to top on mobile and desktop
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const content = document.querySelector('.system-content');
    if (content) content.scrollTo({ top: 0, behavior: 'smooth' });

    // Initialize module data or updates
    if (moduleName === 'catalog') {
        updatePreviewAndStats();
    } else if (moduleName === 'dashboard') {
        updateDashboardData();
    } else if (moduleName === 'orders') {
        renderOrdersTable();
    } else if (moduleName === 'cash') {
        if (typeof renderCashModule === 'function') renderCashModule();
    } else if (moduleName === 'design-requests') {
        renderDesignRequests();
    } else if (moduleName === 'calculator') {
        updateFilamentDropdown();
        syncCostInputsFromState();
        calculatePrintCost();
        renderInternalProductTable();
    } else if (moduleName === 'inventory') {
        renderInventoryGrid();
    } else if (moduleName === 'printers') {
        if (typeof renderPrintersModule === 'function') renderPrintersModule();
    }
};

window.switchCatalogMobileTab = function (tabName) {
    const viewCatalog = document.getElementById('view-catalog');
    const btnEditor = document.getElementById('btn-cat-mob-editor');
    const btnPreview = document.getElementById('btn-cat-mob-preview');
    if (!viewCatalog) return;

    if (tabName === 'editor') {
        viewCatalog.classList.remove('mobile-tab-preview');
        viewCatalog.classList.add('mobile-tab-editor');
        if (btnEditor) btnEditor.classList.add('active');
        if (btnPreview) btnPreview.classList.remove('active');
    } else {
        viewCatalog.classList.remove('mobile-tab-editor');
        viewCatalog.classList.add('mobile-tab-preview');
        if (btnPreview) btnPreview.classList.add('active');
        if (btnEditor) btnEditor.classList.remove('active');
        if (typeof switchTab === 'function') {
            switchTab('preview');
        }
    }
};

// --- INVENTORY (FILAMENT) MANAGEMENT LOGIC ---
window.openAddFilamentModal = function () {
    const modal = document.getElementById('modal-add-filament');
    if (modal) modal.classList.add('active');
};

window.closeAddFilamentModal = function () {
    const modal = document.getElementById('modal-add-filament');
    if (modal) modal.classList.remove('active');
};

window.saveNewFilamentSpool = function () {
    const brand = document.getElementById('fil-brand').value.trim() || 'Grilon3';
    const material = document.getElementById('fil-material').value;
    const color = document.getElementById('fil-color').value.trim() || 'Natural';
    const cost = parseFloat(document.getElementById('fil-cost').value) || 12000;
    const weightGrams = parseFloat(document.getElementById('fil-weight').value) || 1000;

    const spool = {
        id: `spool_${Date.now()}`,
        brand,
        material,
        color,
        cost,
        weightGrams,
        remainingGrams: weightGrams
    };

    if (!appState.inventory) appState.inventory = [];
    appState.inventory.push(spool);

    saveStateToStorage();
    renderInventoryGrid();
    updateFilamentDropdown();
    recalculateInternalCatalog({ showToast: true });
    updateDashboardData();
    closeAddFilamentModal();
    if (typeof pushInventoryToCloud === 'function') pushInventoryToCloud(spool);

    // Reset form fields
    document.getElementById('fil-brand').value = '';
    document.getElementById('fil-color').value = '';
    document.getElementById('fil-cost').value = 12000;
    document.getElementById('fil-weight').value = 1000;
};

window.renderInventoryGrid = function () {
    const grid = document.getElementById('inventory-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (!appState.inventory || appState.inventory.length === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1/-1; text-align: center; padding: 60px; color: var(--text-secondary);">
                No hay bobinas registradas. Haz clic en "Registrar Filamento" para añadir una.
            </div>
        `;
        return;
    }

    appState.inventory.forEach(spool => {
        const percentage = Math.max(0, Math.min(100, (spool.remainingGrams / spool.weightGrams) * 100));

        let progressColor = 'var(--success)';
        if (percentage < 20) progressColor = '#ef4444';
        else if (percentage < 50) progressColor = '#f59e0b';

        const card = document.createElement('div');
        card.className = 'filament-spool-card animate-fade';

        card.innerHTML = `
            <div class="spool-card-header">
                <div>
                    <span class="spool-brand" style="font-weight:600; color:white; font-size:14px;">${spool.brand}</span>
                    <div style="font-size:10px; color:var(--text-muted); margin-top:2px;">${spool.material}</div>
                </div>
                <div class="spool-color-circle" style="background-color: ${getColorHex(spool.color)};" title="${spool.color}"></div>
            </div>
            
            <div style="font-size: 13px; font-weight: 500; color: white; margin-top: 4px;">${spool.color}</div>
            
            <div class="spool-gauge-container" style="margin-top: 10px;">
                <div class="spool-gauge-bar" style="width: ${percentage}%; background-color: ${progressColor};"></div>
            </div>
            
            <div class="spool-meta" style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px;">
                <span>Peso restante:</span>
                <strong style="color: white;">${spool.remainingGrams.toFixed(0)}g / ${spool.weightGrams}g</strong>
            </div>
            
            <div class="spool-meta" style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                <span>Costo Bobina:</span>
                <div style="display: flex; align-items: center; gap: 4px;">
                    <span style="color: var(--text-muted); font-size: 11px;">$</span>
                    <input type="number" style="width: 85px; padding: 2px 6px; font-size: 11px; height: 22px; text-align: right;" value="${spool.cost}" onchange="updateSpoolCost('${spool.id}', this.value)" min="100" step="500" title="Modificar costo de bobina y actualizar catálogo">
                </div>
            </div>
            
            <div class="spool-card-actions" style="display: flex; align-items: center; justify-content: space-between; margin-top: 12px;">
                <div style="display: flex; align-items: center; gap: 6px;">
                    <input type="number" style="width: 70px; padding: 4px 6px; font-size:11px; height:24px;" value="${spool.remainingGrams}" onchange="updateSpoolGrams('${spool.id}', this.value)" min="0" max="${spool.weightGrams}">
                    <span style="font-size:10px; color:var(--text-muted);">g</span>
                </div>
                <button class="action-link delete" onclick="deleteSpool('${spool.id}')" style="font-size:11px; background:none; border:none; color:var(--danger); cursor:pointer;">Eliminar</button>
            </div>
        `;
        grid.appendChild(card);
    });
};

window.updateSpoolGrams = function (id, value) {
    const spool = appState.inventory.find(s => s.id === id);
    if (spool) {
        let grams = parseFloat(value);
        if (isNaN(grams)) grams = spool.weightGrams;
        spool.remainingGrams = Math.max(0, Math.min(spool.weightGrams, grams));
        saveStateToStorage();
        renderInventoryGrid();
        updateDashboardData();
        if (typeof pushInventoryToCloud === 'function') pushInventoryToCloud(spool);
    }
};

window.updateSpoolCost = function (id, value) {
    const spool = appState.inventory.find(s => s.id === id);
    if (spool) {
        let cost = parseFloat(value);
        if (isNaN(cost) || cost <= 0) cost = 12000;
        spool.cost = cost;
        saveStateToStorage();
        updateFilamentDropdown();
        calculatePrintCost();
        recalculateInternalCatalog({ showToast: true });
        updateDashboardData();
        if (typeof pushInventoryToCloud === 'function') pushInventoryToCloud(spool);
    }
};

window.deleteSpool = function (id) {
    if (confirm('¿Estás seguro de que deseas eliminar esta bobina de filamento?')) {
        appState.inventory = appState.inventory.filter(s => s.id !== id);
        saveStateToStorage();
        renderInventoryGrid();
        updateFilamentDropdown();
        recalculateInternalCatalog();
        updateDashboardData();
        if (typeof deleteInventoryFromCloud === 'function') deleteInventoryFromCloud(id);
    }
};

function getColorHex(colorName) {
    const name = colorName.toLowerCase();
    if (name.includes('rojo') || name.includes('red')) return '#ef4444';
    if (name.includes('verde') || name.includes('green')) return '#10b981';
    if (name.includes('azul') || name.includes('blue')) return '#3b82f6';
    if (name.includes('amarillo') || name.includes('yellow')) return '#f59e0b';
    if (name.includes('negro') || name.includes('black')) return '#111827';
    if (name.includes('blanco') || name.includes('white')) return '#f9fafb';
    if (name.includes('gris') || name.includes('grey') || name.includes('gray')) return '#6b7280';
    if (name.includes('naranja') || name.includes('orange')) return '#f97316';
    if (name.includes('violeta') || name.includes('purpura') || name.includes('purple')) return '#8b5cf6';
    if (name.includes('rosa') || name.includes('pink')) return '#ec4899';
    if (name.includes('oro') || name.includes('gold') || name.includes('dorado')) return '#d97706';
    if (name.includes('plata') || name.includes('silver')) return '#9ca3af';
    if (name.includes('cobre') || name.includes('copper')) return '#b45309';
    return '#4f46e5';
}

// --- COST CALCULATOR & INTERNAL CATALOG LOGIC ---
window.updateFilamentDropdown = function () {
    const select = document.getElementById('calc-filament');
    if (!select) return;

    const previousVal = select.value;
    select.innerHTML = '';

    if (!appState.inventory || appState.inventory.length === 0) {
        const opt = document.createElement('option');
        opt.value = 'default_12000_1000';
        opt.textContent = 'Bobina Genérica ($12.000 / 1000g)';
        select.appendChild(opt);
        return;
    }

    appState.inventory.forEach(spool => {
        const opt = document.createElement('option');
        opt.value = spool.id;
        opt.textContent = `${spool.brand} ${spool.material} (${spool.color}) - $ ${spool.cost.toLocaleString('es-AR')}`;
        select.appendChild(opt);
    });

    if (previousVal && Array.from(select.options).some(o => o.value === previousVal)) {
        select.value = previousVal;
    } else if (appState.costSettings && appState.costSettings.spoolId) {
        if (Array.from(select.options).some(o => o.value === appState.costSettings.spoolId)) {
            select.value = appState.costSettings.spoolId;
        }
    }
};

window.syncCostInputsFromState = function () {
    if (!appState.costSettings) return;
    const sets = appState.costSettings;
    const electricityInput = document.getElementById('calc-electricity');
    const depreciationInput = document.getElementById('calc-depreciation');
    const errorMarginInput = document.getElementById('calc-error-margin');
    const markupInput = document.getElementById('calc-markup');
    const filamentSelect = document.getElementById('calc-filament');

    if (electricityInput && sets.electricityRate !== undefined) electricityInput.value = sets.electricityRate;
    if (depreciationInput && sets.depreciationRate !== undefined) depreciationInput.value = sets.depreciationRate;
    if (errorMarginInput && sets.errorMarginPercent !== undefined) errorMarginInput.value = sets.errorMarginPercent;
    if (markupInput && sets.markupPercent !== undefined) markupInput.value = sets.markupPercent;
    if (filamentSelect && sets.spoolId) {
        if (Array.from(filamentSelect.options).some(o => o.value === sets.spoolId)) {
            filamentSelect.value = sets.spoolId;
        }
    }
};

window.showToast = function (msg) {
    let toast = document.getElementById('system-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'system-toast';
        toast.className = 'system-toast';
        document.body.appendChild(toast);
    }
    toast.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" style="width:18px; height:18px; color:var(--success);" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>${msg}</span>
    `;
    toast.classList.add('show');
    clearTimeout(window._toastTimeout);
    window._toastTimeout = setTimeout(() => {
        toast.classList.remove('show');
    }, 3200);
};

window.calculatePrintCost = function () {
    const select = document.getElementById('calc-filament');
    if (!select) return;

    let spoolCost = 12000;
    let spoolWeight = 1000;

    const selectedId = select.value;
    if (selectedId && selectedId !== 'default_12000_1000') {
        const spool = (appState.inventory || []).find(s => s.id === selectedId);
        if (spool) {
            spoolCost = spool.cost;
            spoolWeight = spool.weightGrams;
        }
    }

    const weight = parseFloat(document.getElementById('calc-weight')?.value) || 0;
    const hours = parseFloat(document.getElementById('calc-hours')?.value) || 0;
    const errorPercent = parseFloat(document.getElementById('calc-error-margin')?.value) || 0;
    const markup = parseFloat(document.getElementById('calc-markup')?.value) || 0;
    const electricityRate = parseFloat(document.getElementById('calc-electricity')?.value) || 0;
    const depreciationRate = parseFloat(document.getElementById('calc-depreciation')?.value) || 0;

    const materialCost = weight * (spoolCost / spoolWeight);
    const errorMarginCost = materialCost * (errorPercent / 100);
    const electricityCost = hours * electricityRate;
    const depreciationCost = hours * depreciationRate;
    const netCost = materialCost + errorMarginCost + electricityCost + depreciationCost;
    const profitCost = netCost * (markup / 100);
    const suggestedPrice = netCost + profitCost;

    const elMat = document.getElementById('calc-cost-material');
    const elErr = document.getElementById('calc-cost-error');
    const elElec = document.getElementById('calc-cost-electricity');
    const elDep = document.getElementById('calc-cost-depreciation');
    const elNet = document.getElementById('calc-cost-net');
    const elPrice = document.getElementById('calc-price-suggested');

    if (elMat) elMat.textContent = `$ ${materialCost.toFixed(2)}`;
    if (elErr) elErr.textContent = `$ ${errorMarginCost.toFixed(2)}`;
    if (elElec) elElec.textContent = `$ ${electricityCost.toFixed(2)}`;
    if (elDep) elDep.textContent = `$ ${depreciationCost.toFixed(2)}`;
    if (elNet) elNet.textContent = `$ ${netCost.toFixed(2)}`;
    if (elPrice) elPrice.textContent = `$ ${suggestedPrice.toFixed(2)}`;
};

window.onCostFormChange = function (event) {
    calculatePrintCost();
    const targetId = event && event.target ? event.target.id : '';
    // If the input modified is a cost factor, instantly update the entire internal catalog
    if (['calc-electricity', 'calc-depreciation', 'calc-error-margin', 'calc-markup', 'calc-filament'].includes(targetId)) {
        recalculateInternalCatalog({ silent: true });
    }
};

window.onFilamentDropdownChange = function () {
    calculatePrintCost();
    recalculateInternalCatalog({ silent: true });
};

// Recalculates all items in the internal catalog with current cost parameters
window.recalculateInternalCatalog = function (options = {}) {
    const electricityInput = document.getElementById('calc-electricity');
    const depreciationInput = document.getElementById('calc-depreciation');
    const errorMarginInput = document.getElementById('calc-error-margin');
    const markupInput = document.getElementById('calc-markup');
    const filamentSelect = document.getElementById('calc-filament');

    const electricityRate = electricityInput ? (parseFloat(electricityInput.value) || 0) : (appState.costSettings?.electricityRate ?? 15);
    const depreciationRate = depreciationInput ? (parseFloat(depreciationInput.value) || 0) : (appState.costSettings?.depreciationRate ?? 25);
    const errorPercent = errorMarginInput ? (parseFloat(errorMarginInput.value) || 0) : (appState.costSettings?.errorMarginPercent ?? 10);
    const markup = markupInput ? (parseFloat(markupInput.value) || 0) : (appState.costSettings?.markupPercent ?? 150);
    const selectedSpoolId = filamentSelect ? filamentSelect.value : (appState.costSettings?.spoolId || '');

    // Persist cost settings in appState
    appState.costSettings = {
        electricityRate,
        depreciationRate,
        errorMarginPercent: errorPercent,
        markupPercent: markup,
        spoolId: selectedSpoolId
    };

    // Determine fallback/default spool cost and weight from active select
    let activeSpoolCost = 12000;
    let activeSpoolWeight = 1000;
    if (selectedSpoolId && selectedSpoolId !== 'default_12000_1000') {
        const found = (appState.inventory || []).find(s => s.id === selectedSpoolId);
        if (found) {
            activeSpoolCost = found.cost;
            activeSpoolWeight = found.weightGrams;
        }
    }

    if (!appState.internalProducts) appState.internalProducts = [];

    appState.internalProducts.forEach(prod => {
        const weight = parseFloat(prod.weightGrams) || 0;
        const hours = parseFloat(prod.hours) || 0;

        let spoolCost = activeSpoolCost;
        let spoolWeight = activeSpoolWeight;

        if (prod.spoolId && prod.spoolId !== 'default_12000_1000') {
            const specificSpool = (appState.inventory || []).find(s => s.id === prod.spoolId);
            if (specificSpool) {
                spoolCost = specificSpool.cost;
                spoolWeight = specificSpool.weightGrams;
            }
        }

        const itemMarkup = (prod.customMarkup !== undefined && prod.customMarkup !== null) ? prod.customMarkup : markup;
        const itemErrorMargin = (prod.customErrorMargin !== undefined && prod.customErrorMargin !== null) ? prod.customErrorMargin : errorPercent;

        const materialCost = weight * (spoolCost / spoolWeight);
        const errorMarginCost = materialCost * (itemErrorMargin / 100);
        const electricityCost = hours * electricityRate;
        const depreciationCost = hours * depreciationRate;
        const netCost = materialCost + errorMarginCost + electricityCost + depreciationCost;
        const profitCost = netCost * (itemMarkup / 100);
        const suggestedPrice = netCost + profitCost;

        prod.materialCost = materialCost;
        prod.errorMarginPercent = itemErrorMargin;
        prod.errorMarginCost = errorMarginCost;
        prod.electricityRate = electricityRate;
        prod.electricityCost = electricityCost;
        prod.depreciationRate = depreciationRate;
        prod.depreciationCost = depreciationCost;
        prod.netCost = netCost;
        prod.markupPercent = itemMarkup;
        prod.profitCost = profitCost;
        prod.suggestedPrice = suggestedPrice;

        // Auto-update price of linked product in sales catalog
        if (appState.products && appState.products.length > 0) {
            const linkedProd = appState.products.find(p => p.internalProdId === prod.id);
            if (linkedProd) {
                linkedProd.price = `$ ${suggestedPrice.toFixed(2)}`;
            }
        }
    });

    saveStateToStorage();
    renderInternalProductTable();

    if (options.showToast) {
        showToast('Catálogo interno recalculado y actualizado con éxito.');
    }
};

let currentCalcProductImage = '';
let currentEditProductImage = '';

function compressProductImageFile(file, maxDim = 720, quality = 0.78) {
    return new Promise((resolve, reject) => {
        if (!file) return resolve('');
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                let width = img.width;
                let height = img.height;
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = () => resolve(e.target.result || '');
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function updateCalcProductImageUI(dataUrl, labelText) {
    currentCalcProductImage = dataUrl || '';
    const preview = document.getElementById('calc-prod-image-preview');
    const label = document.getElementById('calc-prod-image-label');
    const clearBtn = document.getElementById('btn-clear-calc-image');
    const input = document.getElementById('calc-prod-image-input');

    if (currentCalcProductImage) {
        if (preview) {
            preview.src = currentCalcProductImage;
            preview.style.display = 'block';
        }
        if (label) {
            label.style.color = '#25D366';
            label.textContent = labelText || '✅ Foto lista para enviar por WhatsApp';
        }
        if (clearBtn) clearBtn.style.display = 'inline-flex';
    } else {
        if (preview) {
            preview.src = '';
            preview.style.display = 'none';
        }
        if (label) {
            label.style.color = 'var(--text-secondary)';
            label.innerHTML = '📷 Sin foto (pega con <strong>Ctrl+V</strong> o adjunta)';
        }
        if (clearBtn) clearBtn.style.display = 'none';
        if (input) input.value = '';
    }
}

window.onCalcProductImageSelect = async function (event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    try {
        const compressed = await compressProductImageFile(file);
        updateCalcProductImageUI(compressed, `✅ ${file.name}`);
    } catch (e) {
        showToast('Error al cargar la imagen.');
    }
};

window.clearCalcProductImage = function () {
    updateCalcProductImageUI('');
};

function updateEditProductImageUI(dataUrl, labelText) {
    currentEditProductImage = dataUrl || '';
    const preview = document.getElementById('edit-prod-image-preview');
    const label = document.getElementById('edit-prod-image-label');
    const clearBtn = document.getElementById('btn-clear-edit-image');
    const input = document.getElementById('edit-prod-image-input');

    if (currentEditProductImage) {
        if (preview) {
            preview.src = currentEditProductImage;
            preview.style.display = 'block';
        }
        if (label) {
            label.style.color = '#25D366';
            label.textContent = labelText || '✅ Foto cargada';
        }
        if (clearBtn) clearBtn.style.display = 'inline-flex';
    } else {
        if (preview) {
            preview.src = '';
            preview.style.display = 'none';
        }
        if (label) {
            label.style.color = 'var(--text-secondary)';
            label.innerHTML = '📷 Sin foto (pega con <strong>Ctrl+V</strong> o adjunta)';
        }
        if (clearBtn) clearBtn.style.display = 'none';
        if (input) input.value = '';
    }
}

window.onEditProductImageSelect = async function (event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    try {
        const compressed = await compressProductImageFile(file);
        updateEditProductImageUI(compressed, `✅ ${file.name}`);
    } catch (e) {
        showToast('Error al cargar la imagen.');
    }
};

window.clearEditProductImage = function () {
    updateEditProductImageUI('');
};

async function applyPastedOrDroppedProductImage(fileOrBlob, targetMode = 'calc', sourceLabel = 'Imagen pegada') {
    if (!fileOrBlob) return false;
    try {
        const compressed = await compressProductImageFile(fileOrBlob);
        if (!compressed) return false;
        if (targetMode === 'edit') {
            updateEditProductImageUI(compressed, `✅ ${sourceLabel}`);
        } else {
            updateCalcProductImageUI(compressed, `✅ ${sourceLabel}`);
        }
        showToast('📸 Imagen pegada correctamente');
        return true;
    } catch (e) {
        showToast('Error al procesar la imagen pegada.');
        return false;
    }
}

function extractImageFromClipboardData(clipboardData) {
    if (!clipboardData) return null;
    if (clipboardData.items && clipboardData.items.length > 0) {
        for (let i = 0; i < clipboardData.items.length; i++) {
            const item = clipboardData.items[i];
            if (item.type && item.type.startsWith('image/')) {
                const blob = item.getAsFile();
                if (blob) return blob;
            }
        }
    }
    if (clipboardData.files && clipboardData.files.length > 0) {
        for (let i = 0; i < clipboardData.files.length; i++) {
            const file = clipboardData.files[i];
            if (file.type && file.type.startsWith('image/')) {
                return file;
            }
        }
    }
    return null;
}

window.handleProductImagePaste = async function (event, targetMode = 'calc') {
    const blob = extractImageFromClipboardData(event?.clipboardData);
    if (!blob) return;
    event.preventDefault();
    event.stopPropagation();
    await applyPastedOrDroppedProductImage(blob, targetMode, 'Imagen pegada del portapapeles');
};

window.handleProductImageDrop = async function (event, targetMode = 'calc') {
    event.preventDefault();
    event.stopPropagation();
    const dropzone = event.currentTarget;
    if (dropzone) dropzone.style.borderColor = 'var(--border-color)';
    const files = event?.dataTransfer?.files;
    if (files && files.length > 0) {
        const imgFile = Array.from(files).find(f => f.type && f.type.startsWith('image/'));
        if (imgFile) {
            await applyPastedOrDroppedProductImage(imgFile, targetMode, imgFile.name || 'Imagen arrastrada');
        }
    }
};

window.pasteProductImageFromButton = async function (targetMode = 'calc') {
    if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        try {
            const clipboardItems = await navigator.clipboard.read();
            for (const item of clipboardItems) {
                const imgType = (item.types || []).find(t => t.startsWith('image/'));
                if (imgType) {
                    const blob = await item.getType(imgType);
                    if (blob) {
                        await applyPastedOrDroppedProductImage(blob, targetMode, 'Imagen pegada del portapapeles');
                        return;
                    }
                }
            }
            showToast('⚠️ No hay ninguna imagen copiada en el portapapeles.');
            return;
        } catch (err) {
            // If browser permission prompt was denied or unsupported, focus the dropzone so Ctrl+V works
        }
    }
    const zoneId = targetMode === 'edit' ? 'edit-prod-image-dropzone' : 'calc-prod-image-dropzone';
    const zone = document.getElementById(zoneId);
    if (zone) zone.focus();
    showToast('Presiona Ctrl + V en tu teclado para pegar la imagen.');
};

// Global paste listener so pressing Ctrl+V anywhere in the Cost Calculator or Edit Modal pastes the copied image
document.addEventListener('paste', async (event) => {
    const blob = extractImageFromClipboardData(event?.clipboardData);
    if (!blob) return;

    const editModal = document.getElementById('modal-edit-internal-product');
    if (editModal && editModal.classList.contains('active')) {
        event.preventDefault();
        await applyPastedOrDroppedProductImage(blob, 'edit', 'Imagen pegada del portapapeles');
        return;
    }

    const calcView = document.getElementById('view-calculator');
    if (calcView && calcView.classList.contains('active')) {
        event.preventDefault();
        await applyPastedOrDroppedProductImage(blob, 'calc', 'Imagen pegada del portapapeles');
    }
});

// Saves calculated item directly to the Catálogo Interno
window.pushCalculatedProductToCatalog = function () {
    const nameInput = document.getElementById('calc-prod-name');
    const name = nameInput.value.trim();

    if (!name) {
        alert('Por favor, ingresa un nombre para el producto antes de agregarlo al catálogo.');
        return;
    }

    const select = document.getElementById('calc-filament');
    const selectedId = select ? select.value : '';
    let spoolCost = 12000;
    let spoolWeight = 1000;

    if (selectedId && selectedId !== 'default_12000_1000') {
        const spool = (appState.inventory || []).find(s => s.id === selectedId);
        if (spool) {
            spoolCost = spool.cost;
            spoolWeight = spool.weightGrams;
        }
    }

    const weight = parseFloat(document.getElementById('calc-weight')?.value) || 0;
    const hours = parseFloat(document.getElementById('calc-hours')?.value) || 0;
    const errorPercent = parseFloat(document.getElementById('calc-error-margin')?.value) || 0;
    const markup = parseFloat(document.getElementById('calc-markup')?.value) || 0;
    const electricityRate = parseFloat(document.getElementById('calc-electricity')?.value) || 0;
    const depreciationRate = parseFloat(document.getElementById('calc-depreciation')?.value) || 0;

    const materialCost = weight * (spoolCost / spoolWeight);
    const errorMarginCost = materialCost * (errorPercent / 100);
    const electricityCost = hours * electricityRate;
    const depreciationCost = hours * depreciationRate;
    const netCost = materialCost + errorMarginCost + electricityCost + depreciationCost;
    const profitCost = netCost * (markup / 100);
    const suggestedPrice = netCost + profitCost;

    const newProd = {
        id: `prod_calc_${Date.now()}`,
        title: name,
        weightGrams: weight,
        hours: hours,
        spoolId: (selectedId && selectedId !== 'default_12000_1000') ? selectedId : null,
        materialCost: materialCost,
        errorMarginPercent: errorPercent,
        errorMarginCost: errorMarginCost,
        electricityRate: electricityRate,
        electricityCost: electricityCost,
        depreciationRate: depreciationRate,
        depreciationCost: depreciationCost,
        netCost: netCost,
        markupPercent: markup,
        profitCost: profitCost,
        suggestedPrice: suggestedPrice,
        category: 'Calculado',
        imageSrc: currentCalcProductImage || (appState.imagePool && appState.imagePool.length > 0 ? appState.imagePool[0].src : "")
    };

    if (!appState.internalProducts) appState.internalProducts = [];
    appState.internalProducts.push(newProd);

    nameInput.value = '';
    clearCalcProductImage();

    saveStateToStorage();
    renderInternalProductTable();
    showToast(`¡"${name}" guardado en el Catálogo Interno!`);
    if (typeof pushInternalProductToCloud === 'function') pushInternalProductToCloud(newProd);
    if (typeof notifyNewCostWhatsApp === 'function') notifyNewCostWhatsApp(newProd, false);
};

window.clearInternalCatalogSearch = function () {
    const searchInput = document.getElementById('internal-catalog-search');
    if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
    }
    renderInternalProductTable();
};

function normalizeSearchStr(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

// Render Catálogo Interno Tabular Sheet
window.renderInternalProductTable = function () {
    const tbody = document.getElementById('calculator-internal-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    const searchInput = document.getElementById('internal-catalog-search');
    const clearBtn = document.getElementById('btn-clear-internal-search');
    const rawQuery = searchInput ? searchInput.value.trim() : '';
    const query = normalizeSearchStr(rawQuery);
    if (clearBtn) clearBtn.style.display = rawQuery ? 'block' : 'none';

    if (!appState.internalProducts || appState.internalProducts.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="11" style="text-align:center;color:var(--text-secondary);padding:30px;">
                    No hay productos guardados en tu catálogo interno. Usa los controles superiores para calcular y guardar un item.
                </td>
            </tr>
        `;
        return;
    }

    const filteredProducts = query
        ? appState.internalProducts.filter(prod => {
            const titleMatch = normalizeSearchStr(prod.title).includes(query);
            let spoolText = '';
            if (prod.spoolId && prod.spoolId !== 'default_12000_1000') {
                const spool = (appState.inventory || []).find(s => s.id === prod.spoolId);
                if (spool) spoolText = `${spool.brand} ${spool.material} ${spool.color}`;
            }
            const spoolMatch = normalizeSearchStr(spoolText).includes(query);
            const priceMatch = String((prod.suggestedPrice || 0).toFixed(2)).includes(query);
            const weightMatch = `${prod.weightGrams || 0}g`.includes(query);
            return titleMatch || spoolMatch || priceMatch || weightMatch;
        })
        : appState.internalProducts;

    if (filteredProducts.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="11" style="text-align:center;color:var(--text-secondary);padding:30px;">
                    No se encontraron productos en el catálogo interno que coincidan con "<strong>${rawQuery}</strong>".
                </td>
            </tr>
        `;
        return;
    }

    filteredProducts.forEach(prod => {
        const tr = document.createElement('tr');
        tr.className = 'catalog-row-updated';

        const weight = prod.weightGrams || 0;
        const matCost = prod.materialCost || 0;
        const hours = prod.hours || 0;
        const elecCost = prod.electricityCost || 0;
        const depCost = prod.depreciationCost || 0;
        const errCost = prod.errorMarginCost || 0;
        const net = prod.netCost || 0;
        const profit = prod.profitCost || 0;
        const suggested = prod.suggestedPrice || 0;

        const thumbHtml = prod.imageSrc
            ? `<img src="${prod.imageSrc}" alt="${prod.title}" style="width:36px; height:36px; object-fit:cover; border-radius:6px; border:1px solid var(--border-color); flex-shrink:0;">`
            : `<div style="width:36px; height:36px; border-radius:6px; background:rgba(255,255,255,0.05); border:1px dashed var(--border-color); display:flex; align-items:center; justify-content:center; font-size:14px; color:var(--text-secondary); flex-shrink:0;" title="Sin foto">📷</div>`;

        tr.innerHTML = `
            <td>
                <div style="display:flex; align-items:center; gap:10px;">
                    ${thumbHtml}
                    <strong>${prod.title}</strong>
                </div>
            </td>
            <td class="col-suggested" style="text-align: center;"><strong style="color:var(--success); font-size:14px;">$ ${suggested.toFixed(2)}</strong></td>
            <td class="col-time" style="text-align: center;">⏱️ ${hours.toFixed(1)}h</td>
            <td class="col-actions" style="text-align: center;">
                <div style="display:flex; gap:6px; justify-content:center; flex-wrap:nowrap;">
                    <button class="btn btn-secondary btn-small btn-view-prod-action" onclick="openViewInternalProductModal('${prod.id}')" style="padding:4px 8px; font-size:11px; width:auto; color:var(--jf-blue); border-color:rgba(0,153,255,0.35);" title="Ver todos los datos y desglose de costos">
                        👁️ Ver
                    </button>
                    <button class="btn btn-secondary btn-small" onclick="shareInternalProductWhatsApp('${prod.id}')" style="padding:4px 8px; font-size:11px; width:auto; color:#25D366; border-color:rgba(37,211,102,0.35);" title="Enviar o reenviar costo y foto por WhatsApp">
                        📲
                    </button>
                    <button class="btn btn-secondary btn-small" onclick="openEditInternalProductModal('${prod.id}')" style="padding:4px 8px; font-size:11px; width:auto;" title="Editar dimensiones, foto y parámetros">
                        Editar
                    </button>
                    <button class="btn btn-primary btn-small" onclick="publishProductToDigital('${prod.id}')" style="padding:4px 8px; font-size:11px; width:auto;" title="Publicar al catálogo de ventas">
                        Publicar
                    </button>
                    <button class="btn btn-secondary btn-small" onclick="deleteInternalProduct('${prod.id}')" style="padding:4px 8px; font-size:11px; width:auto; color:var(--danger); border-color:rgba(239,68,68,0.2);" title="Eliminar del catálogo interno">
                        Eliminar
                    </button>
                </div>
            </td>
        `;

        tbody.appendChild(tr);
    });
};

window.openViewInternalProductModal = function (id) {
    const prod = (appState.internalProducts || []).find(p => p.id === id);
    if (!prod) return;

    const modal = document.getElementById('modal-view-internal-product');
    const title = document.getElementById('view-prod-modal-title');
    const body = document.getElementById('view-prod-modal-body');
    const btnEdit = document.getElementById('view-prod-btn-edit');

    if (title) title.textContent = prod.title;
    if (btnEdit) {
        btnEdit.onclick = () => {
            closeViewInternalProductModal();
            openEditInternalProductModal(prod.id);
        };
    }

    let spoolName = 'Bobina General';
    if (prod.spoolId && prod.spoolId !== 'default_12000_1000') {
        const spool = (appState.inventory || []).find(s => s.id === prod.spoolId);
        if (spool) spoolName = `${spool.brand} ${spool.material} (${spool.color})`;
    }

    const weight = prod.weightGrams || 0;
    const hours = prod.hours || 0;
    const matCost = prod.materialCost || 0;
    const elecCost = prod.electricityCost || 0;
    const depCost = prod.depreciationCost || 0;
    const errPercent = prod.errorMarginPercent || 10;
    const errCost = prod.errorMarginCost || 0;
    const netCost = prod.netCost || 0;
    const markupPercent = prod.markupPercent || 150;
    const profitCost = prod.profitCost || 0;
    const suggested = prod.suggestedPrice || 0;

    if (body) {
        const imageSectionHtml = prod.imageSrc
            ? `<div style="text-align:center; background:rgba(10,12,16,0.6); border:1px solid var(--border-color); border-radius:12px; padding:10px;">
                   <img src="${prod.imageSrc}" alt="${prod.title}" style="max-width:100%; max-height:200px; object-fit:contain; border-radius:8px;">
               </div>`
            : '';

        body.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 14px;">
                ${imageSectionHtml}
                <!-- Main KPI Card -->
                <div style="background: linear-gradient(135deg, rgba(236,72,153,0.12), rgba(0,153,255,0.12)); border: 1px solid rgba(0,153,255,0.3); border-radius: 14px; padding: 16px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <span style="font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 600; letter-spacing: 0.5px;">Valor Sugerido</span>
                        <h2 style="font-size: 24px; font-weight: 700; color: var(--success); margin-top: 2px;">$ ${suggested.toFixed(2)}</h2>
                    </div>
                    <div style="text-align: right;">
                        <span style="font-size: 11px; color: var(--text-secondary);">Tiempo de Impresión</span>
                        <div style="font-size: 17px; font-weight: 700; color: white; margin-top: 2px;">⏱️ ${hours.toFixed(1)} hs</div>
                    </div>
                </div>

                <!-- Complete Cost Parameters Breakdown -->
                <div style="background: rgba(10, 12, 16, 0.6); border: 1px solid var(--border-color); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 9px; font-size: 12px;">
                    <div style="display: flex; justify-content: space-between; padding-bottom: 6px; border-bottom: 1px solid var(--border-color);">
                        <span style="color: var(--text-secondary);">🧵 Filamento:</span>
                        <strong style="color: white; text-align: right; max-width: 65%;">${spoolName}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-secondary);">⚖️ Peso del Modelo:</span>
                        <strong style="color: white;">${weight.toFixed(0)} gramos</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-secondary);">💵 Costo de Material:</span>
                        <strong style="color: white;">$ ${matCost.toFixed(2)}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-secondary);">⚡ Electricidad (${prod.electricityRate || 15}/h):</span>
                        <strong style="color: white;">$ ${elecCost.toFixed(2)}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-secondary);">🛠️ Desgaste Impresora (${prod.depreciationRate || 25}/h):</span>
                        <strong style="color: white;">$ ${depCost.toFixed(2)}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-secondary);">⚠️ Margen de Error (${errPercent}%):</span>
                        <strong style="color: white;">$ ${errCost.toFixed(2)}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between; padding-top: 8px; border-top: 1px dashed var(--border-color);">
                        <span style="color: var(--text-primary); font-weight: 600;">📊 Costo Total de Producción:</span>
                        <strong style="color: #cbd5e1; font-weight: 700;">$ ${netCost.toFixed(2)}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-secondary);">📈 Margen Ganancia (${markupPercent}%):</span>
                        <strong style="color: var(--jf-blue); font-weight: 700;">+ $ ${profitCost.toFixed(2)}</strong>
                    </div>
                </div>
            </div>
        `;
    }

    if (modal) modal.classList.add('active');
};

window.closeViewInternalProductModal = function () {
    const modal = document.getElementById('modal-view-internal-product');
    if (modal) modal.classList.remove('active');
};

window.deleteInternalProduct = function (id) {
    if (confirm('¿Estás seguro de que deseas eliminar este diseño de tu catálogo interno?')) {
        appState.internalProducts = appState.internalProducts.filter(p => p.id !== id);
        saveStateToStorage();
        renderInternalProductTable();
        showToast('Producto eliminado del catálogo interno.');
        if (typeof deleteInternalProductFromCloud === 'function') deleteInternalProductFromCloud(id);
    }
};

window.openEditInternalProductModal = function (id) {
    const prod = (appState.internalProducts || []).find(p => p.id === id);
    if (!prod) return;

    document.getElementById('edit-prod-id').value = prod.id;
    document.getElementById('edit-prod-title').value = prod.title || '';
    document.getElementById('edit-prod-weight').value = prod.weightGrams || 0;
    document.getElementById('edit-prod-hours').value = prod.hours || 0;
    document.getElementById('edit-prod-markup').value = (prod.customMarkup !== undefined ? prod.customMarkup : prod.markupPercent) || 150;

    updateEditProductImageUI(prod.imageSrc || '', prod.imageSrc ? '✅ Foto actual del producto' : '');

    const spoolSelect = document.getElementById('edit-prod-spool');
    if (spoolSelect) {
        spoolSelect.innerHTML = '<option value="">(Usar bobina activa de la calculadora)</option>';
        (appState.inventory || []).forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.id;
            opt.textContent = `${s.brand} ${s.material} (${s.color}) - $ ${s.cost.toLocaleString('es-AR')}`;
            if (prod.spoolId === s.id) opt.selected = true;
            spoolSelect.appendChild(opt);
        });
    }

    const modal = document.getElementById('modal-edit-internal-product');
    if (modal) modal.classList.add('active');
};

window.closeEditInternalProductModal = function () {
    const modal = document.getElementById('modal-edit-internal-product');
    if (modal) modal.classList.remove('active');
};

window.saveEditedInternalProduct = function () {
    const id = document.getElementById('edit-prod-id').value;
    const prod = (appState.internalProducts || []).find(p => p.id === id);
    if (!prod) return;

    const title = document.getElementById('edit-prod-title').value.trim();
    if (!title) {
        alert('Por favor, ingresa un nombre para el producto.');
        return;
    }

    const weight = parseFloat(document.getElementById('edit-prod-weight').value) || 0;
    const hours = parseFloat(document.getElementById('edit-prod-hours').value) || 0;
    const markup = parseFloat(document.getElementById('edit-prod-markup').value);
    const spoolId = document.getElementById('edit-prod-spool').value || null;

    prod.title = title;
    prod.weightGrams = weight;
    prod.hours = hours;
    prod.spoolId = spoolId;
    prod.imageSrc = currentEditProductImage || '';
    if (!isNaN(markup) && markup >= 0) {
        prod.customMarkup = markup;
        prod.markupPercent = markup;
    }

    if (appState.products && appState.products.length > 0) {
        const linked = appState.products.find(p => p.internalProdId === prod.id);
        if (linked && prod.imageSrc) {
            linked.imageSrc = prod.imageSrc;
            if (typeof pushPublicProductToCloud === 'function') pushPublicProductToCloud(linked);
        }
    }

    closeEditInternalProductModal();
    recalculateInternalCatalog({ showToast: true });
    if (typeof pushInternalProductToCloud === 'function') pushInternalProductToCloud(prod);
    if (typeof notifyNewCostWhatsApp === 'function') notifyNewCostWhatsApp(prod, true);
};

// Copies a template item from Catálogo Interno to Catálogo Público/Digital
window.publishProductToDigital = function (prodId) {
    const internalProd = (appState.internalProducts || []).find(p => p.id === prodId);
    if (!internalProd) return;

    const suggested = internalProd.suggestedPrice || 0;

    // Check if item was already published by internalProdId or exact title
    if (!appState.products) appState.products = [];
    const existing = appState.products.find(p => p.internalProdId === internalProd.id || p.title.trim().toLowerCase() === internalProd.title.trim().toLowerCase());
    if (existing) {
        existing.internalProdId = internalProd.id;
        existing.price = `$ ${suggested.toFixed(2)}`;
        existing.description = `Modelo fabricado en impresión 3D. Peso neto: ${internalProd.weightGrams || 0}g. Tiempo estimado de manufactura: ${internalProd.hours || 0}h.`;
        saveStateToStorage();
        renderProductCardsInEditor();
        updatePreviewAndStats();
        showToast(`¡"${internalProd.title}" actualizado en Catálogo Digital!`);
        if (typeof pushPublicProductToCloud === 'function') pushPublicProductToCloud(existing);
        switchModule('catalog');
        return;
    }

    const clonedProd = {
        id: `prod_pub_${Date.now()}`,
        internalProdId: internalProd.id,
        title: internalProd.title,
        description: `Modelo fabricado en impresión 3D. Peso neto: ${internalProd.weightGrams || 0}g. Tiempo estimado de manufactura: ${internalProd.hours || 0}h.`,
        price: `$ ${suggested.toFixed(2)}`,
        category: 'Calculado',
        imageSrc: internalProd.imageSrc || (appState.imagePool && appState.imagePool.length > 0 ? appState.imagePool[0].src : "")
    };

    appState.products.push(clonedProd);

    saveStateToStorage();
    renderProductCardsInEditor();
    updatePreviewAndStats();

    showToast(`¡"${internalProd.title}" publicado con éxito en tu catálogo de ventas!`);
    if (typeof pushPublicProductToCloud === 'function') pushPublicProductToCloud(clonedProd);
    switchModule('catalog');
};

// Syncs all internal products with matching titles or internalProdIds in the sales catalog
window.syncAllInternalPricesToSalesCatalog = function () {
    if (!appState.internalProducts || appState.internalProducts.length === 0) {
        alert('No hay productos en el catálogo interno para sincronizar.');
        return;
    }

    let updatedCount = 0;
    appState.internalProducts.forEach(internalProd => {
        const matches = (appState.products || []).filter(p => p.internalProdId === internalProd.id || p.title.trim().toLowerCase() === internalProd.title.trim().toLowerCase());
        matches.forEach(p => {
            p.internalProdId = internalProd.id;
            p.price = `$ ${(internalProd.suggestedPrice || 0).toFixed(2)}`;
            updatedCount++;
        });
    });

    if (updatedCount > 0) {
        saveStateToStorage();
        renderProductCardsInEditor();
        updatePreviewAndStats();
        showToast(`Se sincronizaron ${updatedCount} precio(s) con el Catálogo de Ventas.`);
    } else {
        alert('No se encontraron productos coincidentes en el Catálogo de Ventas. Usa el botón "Publicar" en cada fila para agregarlos.');
    }
};

// --- CUSTOMER ORDERS TRACKER LOGIC ---
window.openNewOrderModal = function () {
    const modal = document.getElementById('modal-new-order');
    if (!modal) return;

    const editIdEl = document.getElementById('order-edit-id');
    if (editIdEl) editIdEl.value = '';
    const titleEl = document.getElementById('modal-order-title');
    if (titleEl) titleEl.textContent = 'Registrar Nuevo Pedido';
    const saveBtnEl = document.getElementById('btn-save-order');
    if (saveBtnEl) saveBtnEl.textContent = 'Registrar Pedido';

    document.getElementById('order-client').value = '';
    document.getElementById('order-payment').value = 'Pendiente';

    const today = new Date().toISOString().split('T')[0];
    const orderDateEl = document.getElementById('order-date');
    if (orderDateEl) orderDateEl.value = today;

    const deliveryDateEl = document.getElementById('order-delivery-date');
    if (deliveryDateEl) deliveryDateEl.value = today;

    const searchInput = document.getElementById('order-product-search');
    if (searchInput) searchInput.value = '';

    const customProdInput = document.getElementById('order-custom-product');
    if (customProdInput) customProdInput.value = '';

    const persInput = document.getElementById('order-personalization');
    if (persInput) persInput.value = '';

    const totalQtyInput = document.getElementById('order-total-quantity');
    if (totalQtyInput) totalQtyInput.value = 1;

    const unitPriceInput = document.getElementById('order-suggested-unit-price');
    if (unitPriceInput) unitPriceInput.value = '0.00';

    const totalSugEl = document.getElementById('order-suggested-total-price');
    if (totalSugEl) totalSugEl.value = '$ 0.00';

    const finalPriceInput = document.getElementById('order-final-price');
    if (finalPriceInput) {
        finalPriceInput.value = '0.00';
        finalPriceInput.dataset.userModified = 'false';
    }

    const depositInput = document.getElementById('order-deposit-amount');
    if (depositInput) {
        depositInput.value = '0.00';
        depositInput.dataset.userModified = 'false';
    }
    const depositBox = document.getElementById('order-deposit-box');
    if (depositBox) depositBox.style.display = 'none';

    const extraDescEl = document.getElementById('order-extra-cost-desc');
    if (extraDescEl) extraDescEl.value = '';
    const extraAmtEl = document.getElementById('order-extra-cost-amount');
    if (extraAmtEl) extraAmtEl.value = '0';
    const extraModeEl = document.getElementById('order-extra-cost-mode');
    if (extraModeEl) extraModeEl.value = 'total';
    const extraAddEl = document.getElementById('order-extra-cost-add-price');
    if (extraAddEl) extraAddEl.checked = true;
    const extraBadgeEl = document.getElementById('order-extra-cost-total-badge');
    if (extraBadgeEl) extraBadgeEl.textContent = 'Total extra: $ 0,00';

    const productListBox = document.getElementById('order-product-list');
    if (productListBox) {
        productListBox.innerHTML = '';
        const internalList = appState.internalProducts || [];
        if (internalList.length === 0) {
            productListBox.innerHTML = `
                <div style="color:var(--text-secondary); font-size:12px; padding:16px; text-align:center; line-height:1.5;">
                    ⚠️ No tienes productos guardados en tu <strong>Catálogo Interno</strong>.<br>
                    Puedes indicar un producto personalizado o ajustar los valores en el <strong>Resumen y Precios</strong> de abajo.
                </div>
            `;
        } else {
            internalList.forEach(prod => {
                const item = document.createElement('div');
                item.className = 'order-product-item';
                item.dataset.title = prod.title || '';
                const price = Number(prod.suggestedPrice || 0);
                const weight = Number(prod.weightGrams || 0);
                const hours = Number(prod.hours || 0);
                item.innerHTML = `
                    <label style="display:flex; align-items:center; gap:10px; flex:1; cursor:pointer; margin:0;">
                        <input type="checkbox" class="order-prod-checkbox" value="${prod.title}" data-price="${price}" data-weight="${weight}" onchange="recalculateOrderTotals()">
                        <div style="flex:1;">
                            <strong style="color:var(--text-primary); font-size:13px; display:block;">${prod.title}</strong>
                            <span style="color:var(--text-secondary); font-size:11px;">⚖️ ${weight.toFixed(0)}g • ⏱️ ${hours.toFixed(1)}h</span>
                        </div>
                    </label>
                    <div style="display:flex; align-items:center; gap:10px;">
                        <div style="display:flex; align-items:center; gap:4px;" title="Cantidad de unidades para este producto">
                            <span style="font-size:11px; color:var(--text-secondary);">Cant:</span>
                            <input type="number" class="order-prod-qty" min="1" value="1" step="1" 
                                style="width:52px; padding:4px 6px; font-size:12px; border-radius:4px; text-align:center; background:rgba(10,12,16,0.9); border:1px solid var(--border-color); color:var(--text-primary);" 
                                onclick="event.stopPropagation()" oninput="recalculateOrderTotals()">
                        </div>
                        <div style="color:var(--success); font-weight:700; font-size:13px; min-width:85px; text-align:right;">
                            $ ${price.toFixed(2)}
                        </div>
                    </div>
                `;
                productListBox.appendChild(item);
            });
        }
        productListBox.scrollTop = 0;
    }

    renderSelectedOrderProductsSummary();
    modal.classList.add('active');
};

window.renderSelectedOrderProductsSummary = function () {
    const summaryEl = document.getElementById('order-selected-products-summary');
    if (!summaryEl) return;

    const selectedEntries = [];
    document.querySelectorAll('#order-product-list .order-product-item').forEach(item => {
        const cb = item.querySelector('.order-prod-checkbox');
        const qtyInput = item.querySelector('.order-prod-qty');
        if (cb && cb.checked) {
            const qty = Math.max(1, parseInt(qtyInput ? qtyInput.value : 1, 10) || 1);
            const price = parseFloat(cb.dataset.price) || 0;
            selectedEntries.push({
                title: cb.value,
                qty,
                price,
                subtotal: qty * price
            });
        }
    });

    const customText = (document.getElementById('order-custom-product')?.value || '').trim();
    const persText = (document.getElementById('order-personalization')?.value || '').trim();

    if (selectedEntries.length === 0 && !customText && !persText) {
        summaryEl.style.display = 'none';
        summaryEl.innerHTML = '';
        return;
    }

    const totalUnits = selectedEntries.reduce((acc, it) => acc + it.qty, 0);
    const escAttr = (str) => String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

    let rowsHtml = '';
    selectedEntries.forEach(entry => {
        const safeTitle = escAttr(entry.title);
        rowsHtml += `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 9px; background:rgba(10,12,16,0.75); border:1px solid rgba(56,189,248,0.28); border-radius:6px;">
                <div style="min-width:0; flex:1;">
                    <strong style="font-size:12.5px; color:var(--text-primary); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${entry.title}">
                        ✓ ${entry.title}
                    </strong>
                    <span style="font-size:11px; color:var(--text-secondary);">
                        Unit.: $ ${entry.price.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} • Subt.: <strong style="color:var(--success);">$ ${entry.subtotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </span>
                </div>
                <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <button type="button" class="btn btn-secondary btn-small" onclick="adjustSelectedOrderProductQty('${safeTitle}', -1)" style="width:24px; height:24px; padding:0; font-size:13px; line-height:1;" title="Restar 1">−</button>
                    <span style="min-width:24px; text-align:center; font-weight:700; font-size:12.5px; color:white;">${entry.qty}</span>
                    <button type="button" class="btn btn-secondary btn-small" onclick="adjustSelectedOrderProductQty('${safeTitle}', 1)" style="width:24px; height:24px; padding:0; font-size:13px; line-height:1;" title="Sumar 1">+</button>
                    <button type="button" class="btn btn-secondary btn-small" onclick="removeSelectedOrderProduct('${safeTitle}')" style="width:auto; padding:3px 7px; font-size:11px; color:#f87171; border-color:rgba(239,68,68,0.35); margin-left:3px;" title="Quitar producto del pedido">✕</button>
                </div>
            </div>
        `;
    });

    const customHtml = customText
        ? `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 9px; background:rgba(56,189,248,0.1); border:1px dashed rgba(56,189,248,0.4); border-radius:6px;">
                <div style="min-width:0; flex:1; font-size:12px; color:#bae6fd;">
                    <strong>➕ Modelo Personalizado:</strong> ${customText}
                </div>
                <button type="button" class="btn btn-secondary btn-small" onclick="const inp=document.getElementById('order-custom-product'); if(inp){inp.value=''; onCustomProductInput();}" style="width:auto; padding:2px 7px; font-size:11px; color:#f87171; border-color:rgba(239,68,68,0.3);" title="Borrar producto personalizado">✕</button>
            </div>
        `
        : '';

    const persHtml = persText
        ? `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 9px; background:rgba(168,85,247,0.12); border:1px dashed rgba(192,132,252,0.45); border-radius:6px;">
                <div style="min-width:0; flex:1; font-size:12px; color:#e9d5ff;">
                    <strong>🎨 Personalización / Detalles:</strong> ${persText}
                </div>
                <button type="button" class="btn btn-secondary btn-small" onclick="const inp=document.getElementById('order-personalization'); if(inp){inp.value=''; renderSelectedOrderProductsSummary();}" style="width:auto; padding:2px 7px; font-size:11px; color:#f87171; border-color:rgba(239,68,68,0.3);" title="Borrar personalización">✕</button>
            </div>
        `
        : '';

    const headerLabel = selectedEntries.length > 0
        ? `✅ Productos Seleccionados (${selectedEntries.length} ${selectedEntries.length === 1 ? 'producto' : 'productos'} • ${totalUnits} u.)`
        : (customText ? `➕ Producto Personalizado` : `🎨 Personalización / Detalles`);

    summaryEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:7px;">
            <strong style="font-size:12px; color:#38bdf8; letter-spacing:0.2px;">${headerLabel}</strong>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px;">
            ${rowsHtml}
            ${customHtml}
            ${persHtml}
        </div>
    `;
    summaryEl.style.display = 'block';
};

window.removeSelectedOrderProduct = function (title) {
    const targetLower = String(title || '').trim().toLowerCase();
    document.querySelectorAll('#order-product-list .order-product-item').forEach(item => {
        if ((item.dataset.title || '').trim().toLowerCase() === targetLower) {
            const cb = item.querySelector('.order-prod-checkbox');
            if (cb) cb.checked = false;
            item.classList.remove('selected');
        }
    });
    recalculateOrderTotals();
};

window.adjustSelectedOrderProductQty = function (title, delta) {
    const targetLower = String(title || '').trim().toLowerCase();
    document.querySelectorAll('#order-product-list .order-product-item').forEach(item => {
        if ((item.dataset.title || '').trim().toLowerCase() === targetLower) {
            const qtyInput = item.querySelector('.order-prod-qty');
            if (qtyInput) {
                const nextQty = Math.max(1, (parseInt(qtyInput.value, 10) || 1) + delta);
                qtyInput.value = nextQty;
            }
        }
    });
    recalculateOrderTotals();
};

function getOrderPersonalizationText(order) {
    if (!order) return '';
    if (order.personalization && String(order.personalization).trim()) {
        return String(order.personalization).trim();
    }
    if (Array.isArray(order.items)) {
        const optParts = order.items
            .filter(it => it && (it.isPersonalization || it.isCustomOptional) && it.title)
            .map(it => String(it.title).trim())
            .filter(Boolean);
        if (optParts.length > 0) return optParts.join(' • ');
    }
    if (appState.orderFinancialMeta && appState.orderFinancialMeta[order.id]?.personalization) {
        return String(appState.orderFinancialMeta[order.id].personalization).trim();
    }
    // Legacy compatibility: if customProduct was stored alongside catalog products
    if (order.customProduct && String(order.customProduct).trim()) {
        const productsStr = Array.isArray(order.products) ? order.products.join(' ').toLowerCase() : '';
        if (!productsStr.includes(String(order.customProduct).trim().toLowerCase())) {
            return String(order.customProduct).trim();
        }
    }
    if (appState.orderFinancialMeta && appState.orderFinancialMeta[order.id]?.customProduct) {
        const metaCustom = String(appState.orderFinancialMeta[order.id].customProduct).trim();
        const productsStr = Array.isArray(order.products) ? order.products.join(' ').toLowerCase() : '';
        if (metaCustom && !productsStr.includes(metaCustom.toLowerCase())) {
            return metaCustom;
        }
    }
    return '';
}

function getOrderExtraCostInfo(order) {
    if (!order) return { desc: '', amount: 0, mode: 'total', total: 0, addToPrice: true };

    const meta = (appState.orderFinancialMeta && appState.orderFinancialMeta[order.id]) || {};
    const extraItem = Array.isArray(order.items) ? order.items.find(it => it && it.isExtraCost) : null;

    const desc = String(order.extraCostDesc || extraItem?.title || meta.extraCostDesc || '').trim();
    const mode = order.extraCostMode || extraItem?.mode || meta.extraCostMode || 'total';
    const amount = Math.max(0, Number(order.extraCostAmount ?? extraItem?.amount ?? meta.extraCostAmount ?? 0) || 0);
    const qty = Math.max(1, Number(order.quantity || 1));
    const computedTotal = mode === 'per_unit' ? (amount * qty) : amount;
    const storedTotal = Number(order.extraCostTotal ?? extraItem?.total ?? meta.extraCostTotal ?? 0) || 0;
    const total = storedTotal > 0 ? storedTotal : computedTotal;
    const addToPrice = order.extraCostAddToPrice !== undefined
        ? !!order.extraCostAddToPrice
        : (extraItem ? extraItem.addToPrice !== false : (meta.extraCostAddToPrice !== undefined ? !!meta.extraCostAddToPrice : true));

    return {
        desc,
        amount: Number(amount.toFixed(2)),
        mode,
        total: Number(Math.max(0, total).toFixed(2)),
        addToPrice
    };
}

function readCurrentModalExtraCost(overrideQty) {
    const desc = (document.getElementById('order-extra-cost-desc')?.value || '').trim();
    const amount = Math.max(0, parseFloat(document.getElementById('order-extra-cost-amount')?.value || 0) || 0);
    const mode = document.getElementById('order-extra-cost-mode')?.value === 'per_unit' ? 'per_unit' : 'total';
    const addToPrice = document.getElementById('order-extra-cost-add-price')?.checked !== false;
    const qty = Math.max(1, parseInt(overrideQty !== undefined ? overrideQty : (document.getElementById('order-total-quantity')?.value || 1), 10) || 1);
    const total = Number((mode === 'per_unit' ? amount * qty : amount).toFixed(2));

    const badgeEl = document.getElementById('order-extra-cost-total-badge');
    if (badgeEl) {
        if (total > 0) {
            const perUnitHint = mode === 'per_unit' ? ` (${qty} × $ ${amount.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : '';
            badgeEl.textContent = `Total extra: $ ${total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${perUnitHint}`;
            badgeEl.style.color = '#fbbf24';
            badgeEl.style.borderColor = 'rgba(245, 158, 11, 0.45)';
        } else {
            badgeEl.textContent = 'Total extra: $ 0,00';
            badgeEl.style.color = 'var(--text-secondary)';
            badgeEl.style.borderColor = 'var(--border-color)';
        }
    }

    return { desc, amount: Number(amount.toFixed(2)), mode, total, addToPrice };
}

window.onOrderExtraCostChange = function () {
    const checkedBoxes = document.querySelectorAll('#order-product-list .order-prod-checkbox:checked');
    if (checkedBoxes.length > 0) {
        recalculateOrderTotals();
    } else {
        onOrderFinancialChange('extra');
    }
};

function getOrderCustomProductText(order) {
    return getOrderPersonalizationText(order);
}

window.openEditOrderModal = function (orderId) {
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;

    // Initialize clean modal and product list first
    openNewOrderModal();

    const editIdEl = document.getElementById('order-edit-id');
    if (editIdEl) editIdEl.value = order.id;
    const titleEl = document.getElementById('modal-order-title');
    if (titleEl) titleEl.textContent = `Editar Pedido #${order.id.slice(-4)}`;
    const saveBtnEl = document.getElementById('btn-save-order');
    if (saveBtnEl) saveBtnEl.textContent = 'Guardar Cambios';

    document.getElementById('order-client').value = order.clientName || '';
    document.getElementById('order-payment').value = order.payment || 'Pendiente';

    const today = new Date().toISOString().split('T')[0];
    const rawOrderDate = order.orderDate || (order.id && !isNaN(parseInt(order.id.replace('order_', ''))) ? new Date(parseInt(order.id.replace('order_', ''))).toISOString().split('T')[0] : order.date) || today;
    const rawDeliveryDate = order.deliveryDate || order.date || rawOrderDate;

    const orderDateEl = document.getElementById('order-date');
    if (orderDateEl) orderDateEl.value = rawOrderDate;
    const deliveryDateEl = document.getElementById('order-delivery-date');
    if (deliveryDateEl) deliveryDateEl.value = rawDeliveryDate;

    // Extract items to match against catalog checkboxes, custom product input, or personalization
    const parsedOrderItems = [];
    const savedPersonalizationParts = [];

    if (Array.isArray(order.items) && order.items.length > 0) {
        order.items.forEach(it => {
            if (!it || !it.title || it.isExtraCost) return;
            if (it.isPersonalization || it.isCustomOptional) {
                savedPersonalizationParts.push(String(it.title).trim());
            } else {
                parsedOrderItems.push({
                    title: String(it.title).trim(),
                    quantity: Math.max(1, parseInt(it.quantity || 1, 10) || 1)
                });
            }
        });
    } else if (Array.isArray(order.products) && order.products.length > 0) {
        order.products.forEach(rawStr => {
            const str = String(rawStr || '').trim();
            if (!str) return;
            const match = str.match(/^(\d+)x\s+(.+)$/i);
            if (match) {
                parsedOrderItems.push({
                    title: match[2].trim(),
                    quantity: Math.max(1, parseInt(match[1], 10) || 1)
                });
            } else {
                parsedOrderItems.push({
                    title: str,
                    quantity: 1
                });
            }
        });
    }

    const unmatchedCustomTitles = [];
    const productListBox = document.getElementById('order-product-list');
    const domItems = Array.from(document.querySelectorAll('#order-product-list .order-product-item'));
    const selectedDomNodes = [];

    parsedOrderItems.forEach(orderIt => {
        const targetLower = orderIt.title.toLowerCase();
        const matchingDom = domItems.find(domEl => (domEl.dataset.title || '').trim().toLowerCase() === targetLower);
        if (matchingDom) {
            const cb = matchingDom.querySelector('.order-prod-checkbox');
            const qtyInput = matchingDom.querySelector('.order-prod-qty');
            if (cb) cb.checked = true;
            if (qtyInput) qtyInput.value = orderIt.quantity;
            matchingDom.classList.add('selected');
            selectedDomNodes.push(matchingDom);
        } else {
            unmatchedCustomTitles.push(orderIt.title);
        }
    });

    // Move selected items to the very top of #order-product-list so they are immediately visible!
    if (productListBox && selectedDomNodes.length > 0) {
        selectedDomNodes.reverse().forEach(node => {
            productListBox.insertBefore(node, productListBox.firstChild);
        });
        productListBox.scrollTop = 0;
    }

    const customProdInput = document.getElementById('order-custom-product');
    if (customProdInput) {
        customProdInput.value = unmatchedCustomTitles.join(', ');
    }

    const explicitPers = getOrderPersonalizationText(order);
    const mergedPersList = [];
    const pushUniquePers = (txt) => {
        const clean = String(txt || '').trim();
        if (clean && !mergedPersList.some(x => x.toLowerCase() === clean.toLowerCase())) {
            mergedPersList.push(clean);
        }
    };
    if (explicitPers) pushUniquePers(explicitPers);
    savedPersonalizationParts.forEach(pushUniquePers);

    const persInput = document.getElementById('order-personalization');
    if (persInput) {
        persInput.value = mergedPersList.join(' • ');
    }

    const quantity = Number(order.quantity || 1);
    const finalPrice = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const suggestedTotal = Number(order.suggestedTotalPrice !== undefined ? order.suggestedTotalPrice : finalPrice);
    const suggestedUnit = Number(order.suggestedUnitPrice !== undefined ? order.suggestedUnitPrice : (quantity > 0 ? (suggestedTotal / quantity) : 0));

    const totalQtyInput = document.getElementById('order-total-quantity');
    if (totalQtyInput) totalQtyInput.value = quantity;

    const unitPriceInput = document.getElementById('order-suggested-unit-price');
    if (unitPriceInput) unitPriceInput.value = suggestedUnit.toFixed(2);

    const totalSugEl = document.getElementById('order-suggested-total-price');
    if (totalSugEl) totalSugEl.value = `$ ${suggestedTotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const finalPriceInput = document.getElementById('order-final-price');
    if (finalPriceInput) {
        finalPriceInput.value = finalPrice.toFixed(2);
        finalPriceInput.dataset.userModified = Math.abs(finalPrice - suggestedTotal) > 0.01 ? 'true' : 'false';
    }

    const depositInput = document.getElementById('order-deposit-amount');
    if (depositInput) {
        const savedDeposit = (order.depositAmount !== undefined && order.depositAmount !== null && !isNaN(Number(order.depositAmount)) && Number(order.depositAmount) > 0)
            ? Number(order.depositAmount)
            : Number((finalPrice * 0.5).toFixed(2));
        depositInput.value = savedDeposit.toFixed(2);
        depositInput.dataset.userModified = (order.depositAmount !== undefined && order.depositAmount !== null) ? 'true' : 'false';
    }

    const extraInfo = getOrderExtraCostInfo(order);
    const extraDescEl = document.getElementById('order-extra-cost-desc');
    if (extraDescEl) extraDescEl.value = extraInfo.desc;
    const extraAmtEl = document.getElementById('order-extra-cost-amount');
    if (extraAmtEl) extraAmtEl.value = extraInfo.amount > 0 ? extraInfo.amount.toFixed(2) : '0';
    const extraModeEl = document.getElementById('order-extra-cost-mode');
    if (extraModeEl) extraModeEl.value = extraInfo.mode;
    const extraAddEl = document.getElementById('order-extra-cost-add-price');
    if (extraAddEl) extraAddEl.checked = extraInfo.addToPrice;
    readCurrentModalExtraCost(quantity);

    onOrderPaymentTypeChange();
    renderSelectedOrderProductsSummary();
};

window.onOrderPaymentTypeChange = function () {
    const payVal = document.getElementById('order-payment')?.value || 'Pendiente';
    const depositBox = document.getElementById('order-deposit-box');
    const depositInput = document.getElementById('order-deposit-amount');
    const finalPrice = Math.max(0, parseFloat(document.getElementById('order-final-price')?.value || 0) || 0);

    if (depositBox) {
        if (payVal === 'Seña Pagada') {
            depositBox.style.display = 'block';
            if (depositInput && (!depositInput.dataset.userModified || depositInput.dataset.userModified === 'false' || (parseFloat(depositInput.value) || 0) <= 0)) {
                depositInput.value = (finalPrice * 0.5).toFixed(2);
            }
            updateOrderDepositBalancePreview();
        } else {
            depositBox.style.display = 'none';
        }
    }
};

window.onOrderFinalPriceInput = function () {
    const payVal = document.getElementById('order-payment')?.value || 'Pendiente';
    const depositInput = document.getElementById('order-deposit-amount');
    const finalPrice = Math.max(0, parseFloat(document.getElementById('order-final-price')?.value || 0) || 0);
    if (payVal === 'Seña Pagada' && depositInput) {
        if (!depositInput.dataset.userModified || depositInput.dataset.userModified === 'false') {
            depositInput.value = (finalPrice * 0.5).toFixed(2);
        }
        updateOrderDepositBalancePreview();
    }
};

window.setOrderDepositPercentage = function (pct) {
    const finalPrice = Math.max(0, parseFloat(document.getElementById('order-final-price')?.value || 0) || 0);
    const depositInput = document.getElementById('order-deposit-amount');
    if (depositInput) {
        depositInput.value = ((finalPrice * (Number(pct) || 50)) / 100).toFixed(2);
        depositInput.dataset.userModified = 'true';
        updateOrderDepositBalancePreview();
    }
};

window.updateOrderDepositBalancePreview = function () {
    const finalPrice = Math.max(0, parseFloat(document.getElementById('order-final-price')?.value || 0) || 0);
    const depositVal = Math.max(0, parseFloat(document.getElementById('order-deposit-amount')?.value || 0) || 0);
    const remaining = Math.max(0, finalPrice - depositVal);
    const previewEl = document.getElementById('order-deposit-remaining-preview');
    if (previewEl) {
        previewEl.textContent = `$ ${remaining.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
};

window.recalculateOrderTotals = function () {
    const items = document.querySelectorAll('.order-product-item');
    let totalQty = 0;
    let totalSuggested = 0;
    let checkedCount = 0;
    let singleUnitPrice = 0;

    items.forEach(item => {
        const cb = item.querySelector('.order-prod-checkbox');
        const qtyInput = item.querySelector('.order-prod-qty');
        if (cb && cb.checked) {
            checkedCount++;
            const price = parseFloat(cb.dataset.price) || 0;
            const qty = Math.max(1, parseInt(qtyInput ? qtyInput.value : 1, 10) || 1);
            totalQty += qty;
            totalSuggested += (price * qty);
            singleUnitPrice = price;
            item.classList.add('selected');
        } else {
            item.classList.remove('selected');
        }
    });

    const totalQtyInput = document.getElementById('order-total-quantity');
    const unitPriceInput = document.getElementById('order-suggested-unit-price');
    const totalSugEl = document.getElementById('order-suggested-total-price');
    const finalPriceInput = document.getElementById('order-final-price');

    if (checkedCount > 0) {
        if (totalQtyInput) totalQtyInput.value = totalQty;
        const extra = readCurrentModalExtraCost(totalQty);
        const totalWithExtra = totalSuggested + (extra.addToPrice ? extra.total : 0);
        const avgUnit = totalQty > 0 ? (totalSuggested / totalQty) : 0;
        if (unitPriceInput) unitPriceInput.value = (checkedCount === 1 ? singleUnitPrice : avgUnit).toFixed(2);
        if (totalSugEl) totalSugEl.value = `$ ${totalWithExtra.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

        if (finalPriceInput && (!finalPriceInput.dataset.userModified || finalPriceInput.dataset.userModified === 'false')) {
            finalPriceInput.value = totalWithExtra.toFixed(2);
        }
    } else {
        const currentQty = Math.max(1, parseInt(totalQtyInput?.value || 1, 10) || 1);
        const currentUnit = Math.max(0, parseFloat(unitPriceInput?.value || 0) || 0);
        const extra = readCurrentModalExtraCost(currentQty);
        const total = (currentQty * currentUnit) + (extra.addToPrice ? extra.total : 0);
        if (totalSugEl) totalSugEl.value = `$ ${total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        if (finalPriceInput && (!finalPriceInput.dataset.userModified || finalPriceInput.dataset.userModified === 'false')) {
            finalPriceInput.value = total.toFixed(2);
        }
    }
    if (typeof onOrderFinalPriceInput === 'function') onOrderFinalPriceInput();
    if (typeof renderSelectedOrderProductsSummary === 'function') renderSelectedOrderProductsSummary();
};

window.onOrderFinancialChange = function (source) {
    const totalQtyInput = document.getElementById('order-total-quantity');
    const unitPriceInput = document.getElementById('order-suggested-unit-price');
    const totalSugEl = document.getElementById('order-suggested-total-price');
    const finalPriceInput = document.getElementById('order-final-price');

    const qty = Math.max(1, parseInt(totalQtyInput?.value || 1, 10) || 1);
    const unit = Math.max(0, parseFloat(unitPriceInput?.value || 0) || 0);
    const extra = readCurrentModalExtraCost(qty);
    const totalSug = (qty * unit) + (extra.addToPrice ? extra.total : 0);

    if (totalSugEl) totalSugEl.value = `$ ${totalSug.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    if (finalPriceInput && (!finalPriceInput.dataset.userModified || finalPriceInput.dataset.userModified === 'false')) {
        finalPriceInput.value = totalSug.toFixed(2);
    }
    if (typeof onOrderFinalPriceInput === 'function') onOrderFinalPriceInput();
    if (typeof renderSelectedOrderProductsSummary === 'function') renderSelectedOrderProductsSummary();
};

window.syncOrderSuggestedPrice = function () {
    const totalQtyInput = document.getElementById('order-total-quantity');
    const unitPriceInput = document.getElementById('order-suggested-unit-price');
    const totalSugEl = document.getElementById('order-suggested-total-price');
    const finalPriceInput = document.getElementById('order-final-price');
    if (!totalSugEl || !finalPriceInput) return;

    const qty = Math.max(1, parseInt(totalQtyInput?.value || 1, 10) || 1);
    const unit = Math.max(0, parseFloat(unitPriceInput?.value || 0) || 0);
    const extra = readCurrentModalExtraCost(qty);
    const totalSug = (qty * unit) + (extra.addToPrice ? extra.total : 0);

    finalPriceInput.value = totalSug.toFixed(2);
    finalPriceInput.dataset.userModified = 'false';
    if (typeof onOrderFinalPriceInput === 'function') onOrderFinalPriceInput();
    showToast('Valor a cobrar igualado al valor total sugerido.');
};

window.onCustomProductInput = function () {
    const customTitle = (document.getElementById('order-custom-product')?.value || '').trim();
    if (customTitle) {
        const checkedBoxes = document.querySelectorAll('.order-prod-checkbox:checked');
        if (checkedBoxes.length === 0) {
            const unitPriceInput = document.getElementById('order-suggested-unit-price');
            if (unitPriceInput && (parseFloat(unitPriceInput.value) || 0) === 0) {
                unitPriceInput.value = '1500.00';
                onOrderFinancialChange('unit');
            }
        }
    }
    if (typeof renderSelectedOrderProductsSummary === 'function') renderSelectedOrderProductsSummary();
};

window.filterOrderProducts = function (query) {
    const q = (query || '').toLowerCase().trim();
    const items = document.querySelectorAll('#order-product-list .order-product-item');
    let visibleCount = 0;
    items.forEach(item => {
        const title = (item.dataset.title || '').toLowerCase();
        if (!q || title.includes(q)) {
            item.style.display = 'flex';
            visibleCount++;
        } else {
            item.style.display = 'none';
        }
    });

    let noResultsEl = document.getElementById('order-product-no-results');
    if (visibleCount === 0 && items.length > 0) {
        if (!noResultsEl) {
            noResultsEl = document.createElement('div');
            noResultsEl.id = 'order-product-no-results';
            noResultsEl.style.cssText = 'color:var(--text-secondary); font-size:12px; padding:16px; text-align:center;';
            noResultsEl.textContent = 'No se encontraron productos con ese nombre.';
            const list = document.getElementById('order-product-list');
            if (list) list.appendChild(noResultsEl);
        }
        noResultsEl.style.display = 'block';
    } else if (noResultsEl) {
        noResultsEl.style.display = 'none';
    }
};

window.closeNewOrderModal = function () {
    const modal = document.getElementById('modal-new-order');
    if (modal) modal.classList.remove('active');
};

window.saveNewOrder = function () {
    const clientName = document.getElementById('order-client').value.trim();
    if (!clientName) {
        alert('Por favor, ingresa el nombre del cliente.');
        return;
    }

    const orderDate = document.getElementById('order-date')?.value || new Date().toISOString().split('T')[0];
    const deliveryDate = document.getElementById('order-delivery-date')?.value || orderDate;
    const payment = document.getElementById('order-payment').value;

    const checkedItems = [];
    document.querySelectorAll('.order-product-item').forEach(item => {
        const cb = item.querySelector('.order-prod-checkbox');
        const qtyInput = item.querySelector('.order-prod-qty');
        if (cb && cb.checked) {
            const qty = Math.max(1, parseInt(qtyInput ? qtyInput.value : 1, 10) || 1);
            const unitPrice = parseFloat(cb.dataset.price) || 0;
            const weight = parseFloat(cb.dataset.weight) || 0;
            checkedItems.push({
                title: cb.value,
                quantity: qty,
                unitSuggestedPrice: unitPrice,
                totalSuggestedPrice: unitPrice * qty,
                weightGrams: weight
            });
        }
    });

    const customProdTitle = (document.getElementById('order-custom-product')?.value || '').trim();
    const personalizationText = (document.getElementById('order-personalization')?.value || '').trim();
    if (checkedItems.length === 0 && !customProdTitle) {
        alert('Por favor, selecciona al menos un producto del catálogo o escribe un producto personalizado.');
        return;
    }

    let totalQuantity = 0;
    let suggestedTotalPrice = 0;
    let suggestedUnitPrice = 0;
    const productsStrings = [];

    if (checkedItems.length > 0) {
        checkedItems.forEach(it => {
            totalQuantity += it.quantity;
            suggestedTotalPrice += it.totalSuggestedPrice;
            productsStrings.push(it.quantity > 1 ? `${it.quantity}x ${it.title}` : it.title);
        });
        if (customProdTitle) {
            productsStrings.push(customProdTitle);
            checkedItems.push({
                title: customProdTitle,
                quantity: 1,
                unitSuggestedPrice: 0,
                totalSuggestedPrice: 0,
                weightGrams: 50,
                isCustom: true
            });
            totalQuantity += 1;
        }
        suggestedUnitPrice = totalQuantity > 0 ? (suggestedTotalPrice / totalQuantity) : 0;
    } else {
        totalQuantity = Math.max(1, parseInt(document.getElementById('order-total-quantity')?.value || 1, 10) || 1);
        suggestedUnitPrice = Math.max(0, parseFloat(document.getElementById('order-suggested-unit-price')?.value || 0) || 0);
        suggestedTotalPrice = totalQuantity * suggestedUnitPrice;
        productsStrings.push(totalQuantity > 1 ? `${totalQuantity}x ${customProdTitle}` : customProdTitle);
        checkedItems.push({
            title: customProdTitle,
            quantity: totalQuantity,
            unitSuggestedPrice: suggestedUnitPrice,
            totalSuggestedPrice: suggestedTotalPrice,
            weightGrams: 50 * totalQuantity,
            isCustom: true
        });
    }

    if (personalizationText) {
        checkedItems.push({
            title: personalizationText,
            quantity: 1,
            unitSuggestedPrice: 0,
            totalSuggestedPrice: 0,
            weightGrams: 0,
            isPersonalization: true,
            isCustomOptional: true
        });
    }

    const extraCost = readCurrentModalExtraCost(totalQuantity);
    if (extraCost.addToPrice && extraCost.total > 0) {
        suggestedTotalPrice += extraCost.total;
    }
    if (extraCost.total > 0 || extraCost.desc) {
        checkedItems.push({
            title: extraCost.desc || 'Costo extra / accesorio',
            quantity: 1,
            unitSuggestedPrice: 0,
            totalSuggestedPrice: 0,
            weightGrams: 0,
            isExtraCost: true,
            amount: extraCost.amount,
            mode: extraCost.mode,
            total: extraCost.total,
            addToPrice: extraCost.addToPrice
        });
    }

    const finalPriceInput = document.getElementById('order-final-price');
    const finalPrice = Math.max(0, parseFloat(finalPriceInput?.value || suggestedTotalPrice) || 0);
    const rawDepositVal = parseFloat(document.getElementById('order-deposit-amount')?.value || 0) || 0;
    const depositAmount = payment === 'Seña Pagada'
        ? Math.min(finalPrice, Math.max(0, rawDepositVal > 0 ? rawDepositVal : Number((finalPrice * 0.5).toFixed(2))))
        : (payment === 'Pagado Completo' ? finalPrice : 0);
    const editId = (document.getElementById('order-edit-id')?.value || '').trim();

    if (!appState.orders) appState.orders = [];

    if (editId) {
        const existingOrder = appState.orders.find(o => o.id === editId);
        if (existingOrder) {
            existingOrder.clientName = clientName;
            existingOrder.orderDate = orderDate;
            existingOrder.date = deliveryDate;
            existingOrder.deliveryDate = deliveryDate;
            existingOrder.quantity = totalQuantity;
            existingOrder.suggestedUnitPrice = Number(suggestedUnitPrice.toFixed(2));
            existingOrder.suggestedTotalPrice = Number(suggestedTotalPrice.toFixed(2));
            existingOrder.finalPrice = Number(finalPrice.toFixed(2));
            existingOrder.totalPrice = Number(finalPrice.toFixed(2));
            existingOrder.products = productsStrings;
            existingOrder.items = checkedItems;
            existingOrder.customProduct = customProdTitle;
            existingOrder.personalization = personalizationText;
            existingOrder.extraCostDesc = extraCost.desc;
            existingOrder.extraCostAmount = extraCost.amount;
            existingOrder.extraCostMode = extraCost.mode;
            existingOrder.extraCostTotal = extraCost.total;
            existingOrder.extraCostAddToPrice = extraCost.addToPrice;
            existingOrder.payment = payment;
            existingOrder.depositAmount = Number(depositAmount.toFixed(2));
            syncOrderFinancialMeta(existingOrder);

            saveStateToStorage();
            renderOrdersTable();
            if (typeof renderCashModule === 'function') renderCashModule();
            updateDashboardData();
            closeNewOrderModal();
            if (typeof pushOrderToCloud === 'function') pushOrderToCloud(existingOrder);
            showToast('Pedido actualizado con éxito.');
            return;
        }
    }

    const newOrder = {
        id: `order_${Date.now()}`,
        clientName,
        orderDate,
        date: deliveryDate,
        deliveryDate,
        quantity: totalQuantity,
        suggestedUnitPrice: Number(suggestedUnitPrice.toFixed(2)),
        suggestedTotalPrice: Number(suggestedTotalPrice.toFixed(2)),
        finalPrice: Number(finalPrice.toFixed(2)),
        totalPrice: Number(finalPrice.toFixed(2)),
        products: productsStrings,
        items: checkedItems,
        customProduct: customProdTitle,
        personalization: personalizationText,
        extraCostDesc: extraCost.desc,
        extraCostAmount: extraCost.amount,
        extraCostMode: extraCost.mode,
        extraCostTotal: extraCost.total,
        extraCostAddToPrice: extraCost.addToPrice,
        status: 'En Cola',
        payment,
        depositAmount: Number(depositAmount.toFixed(2)),
        filamentDeducted: false
    };

    appState.orders.push(newOrder);
    syncOrderFinancialMeta(newOrder);

    saveStateToStorage();
    renderOrdersTable();
    if (typeof renderCashModule === 'function') renderCashModule();
    updateDashboardData();
    closeNewOrderModal();
    if (typeof pushOrderToCloud === 'function') pushOrderToCloud(newOrder);
    showToast('Pedido registrado con éxito.');
    if (typeof notifyNewOrderWhatsApp === 'function') notifyNewOrderWhatsApp(newOrder);
};

function isMobileViewport() {
    return window.innerWidth <= 768;
}

let currentOrderStatusFilter = 'all';
let lastOrdersViewportMobile = isMobileViewport();
let currentOrdersViewMode = lastOrdersViewportMobile
    ? 'cards'
    : (localStorage.getItem('jf3d_orders_view_mode_desktop') || 'table');
let currentOrdersSort = localStorage.getItem('jf3d_orders_sort') || 'orderDate_desc';

window.addEventListener('resize', () => {
    const nowMobile = isMobileViewport();
    if (nowMobile !== lastOrdersViewportMobile) {
        lastOrdersViewportMobile = nowMobile;
        const nextMode = nowMobile ? 'cards' : (localStorage.getItem('jf3d_orders_view_mode_desktop') || 'table');
        if (typeof setOrdersViewMode === 'function') {
            setOrdersViewMode(nextMode, { skipSave: true });
        }
    }
});

window.onOrdersSortSelectChange = function (sortVal) {
    currentOrdersSort = sortVal || 'orderDate_desc';
    try { localStorage.setItem('jf3d_orders_sort', currentOrdersSort); } catch (e) { }
    renderOrdersTable();
};

window.toggleOrderTableSort = function (field) {
    const [curField, curDir] = (currentOrdersSort || 'orderDate_desc').split('_');
    let nextDir = 'asc';
    if (curField === field) {
        nextDir = curDir === 'asc' ? 'desc' : 'asc';
    } else if (field === 'price' || field === 'qty' || field === 'orderDate') {
        nextDir = 'desc';
    }
    const nextSort = `${field}_${nextDir}`;
    currentOrdersSort = nextSort;
    try { localStorage.setItem('jf3d_orders_sort', currentOrdersSort); } catch (e) { }
    const selectEl = document.getElementById('orders-sort-select');
    if (selectEl) {
        if (Array.from(selectEl.options).some(o => o.value === nextSort)) {
            selectEl.value = nextSort;
        }
    }
    renderOrdersTable();
};

function getOrderTimestampForSort(order, dateField) {
    const raw = dateField === 'deliveryDate'
        ? (order.deliveryDate || order.date || order.orderDate)
        : (order.orderDate || order.date);
    if (raw) {
        const ts = Date.parse(raw);
        if (!isNaN(ts)) return ts;
    }
    const idNum = parseInt(String(order.id || '').replace('order_', ''), 10);
    return !isNaN(idNum) ? idNum : 0;
}

function sortOrdersList(list) {
    const sortKey = currentOrdersSort || 'orderDate_desc';
    const sorted = [...list];
    sorted.sort((a, b) => {
        switch (sortKey) {
            case 'orderDate_asc':
                return getOrderTimestampForSort(a, 'orderDate') - getOrderTimestampForSort(b, 'orderDate');
            case 'orderDate_desc':
                return getOrderTimestampForSort(b, 'orderDate') - getOrderTimestampForSort(a, 'orderDate');
            case 'deliveryDate_asc':
                return getOrderTimestampForSort(a, 'deliveryDate') - getOrderTimestampForSort(b, 'deliveryDate');
            case 'deliveryDate_desc':
                return getOrderTimestampForSort(b, 'deliveryDate') - getOrderTimestampForSort(a, 'deliveryDate');
            case 'price_desc': {
                const pa = Number(a.finalPrice !== undefined ? a.finalPrice : (a.totalPrice || 0));
                const pb = Number(b.finalPrice !== undefined ? b.finalPrice : (b.totalPrice || 0));
                return pb - pa;
            }
            case 'price_asc': {
                const pa = Number(a.finalPrice !== undefined ? a.finalPrice : (a.totalPrice || 0));
                const pb = Number(b.finalPrice !== undefined ? b.finalPrice : (b.totalPrice || 0));
                return pa - pb;
            }
            case 'client_asc':
                return String(a.clientName || '').localeCompare(String(b.clientName || ''), 'es', { sensitivity: 'base' });
            case 'client_desc':
                return String(b.clientName || '').localeCompare(String(a.clientName || ''), 'es', { sensitivity: 'base' });
            case 'qty_desc': {
                const qa = Number(a.quantity || 1);
                const qb = Number(b.quantity || 1);
                return qb - qa;
            }
            case 'qty_asc': {
                const qa = Number(a.quantity || 1);
                const qb = Number(b.quantity || 1);
                return qa - qb;
            }
            default:
                return getOrderTimestampForSort(b, 'orderDate') - getOrderTimestampForSort(a, 'orderDate');
        }
    });
    return sorted;
}

function isOrderDeleted(order) {
    return !!(order && (order.deleted || order.status === 'Eliminado'));
}

function normalizeActiveOrderStatus(rawStatus) {
    if (rawStatus === 'Terminado' || rawStatus === 'Entregado' || rawStatus === 'Eliminado') {
        return rawStatus;
    }
    return 'En Cola';
}

window.setOrdersViewMode = function (mode, opts = {}) {
    currentOrdersViewMode = mode === 'cards' ? 'cards' : 'table';
    if (!opts.skipSave && !isMobileViewport()) {
        try { localStorage.setItem('jf3d_orders_view_mode_desktop', currentOrdersViewMode); } catch (e) { }
    }

    const btnTable = document.getElementById('btn-orders-view-table');
    const btnCards = document.getElementById('btn-orders-view-cards');
    const tableWrapper = document.getElementById('orders-table-view-wrapper');
    const cardsWrapper = document.getElementById('orders-cards-view-wrapper');

    if (btnTable) btnTable.classList.toggle('active', currentOrdersViewMode === 'table');
    if (btnCards) btnCards.classList.toggle('active', currentOrdersViewMode === 'cards');
    if (tableWrapper) tableWrapper.style.display = currentOrdersViewMode === 'table' ? 'block' : 'none';
    if (cardsWrapper) cardsWrapper.style.display = currentOrdersViewMode === 'cards' ? 'block' : 'none';
};

window.setOrderStatusFilter = function (statusValue) {
    currentOrderStatusFilter = statusValue || 'all';
    document.querySelectorAll('[id^="filter-order-status-"]').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById(`filter-order-status-${currentOrderStatusFilter}`);
    if (activeBtn) activeBtn.classList.add('active');
    renderOrdersTable();
};

window.resetOrdersFilters = function () {
    currentOrderStatusFilter = 'all';
    activePendingGroupFilter = null;
    document.querySelectorAll('[id^="filter-order-status-"]').forEach(btn => btn.classList.remove('active'));
    const allBtn = document.getElementById('filter-order-status-all');
    if (allBtn) allBtn.classList.add('active');

    const paySelect = document.getElementById('orders-filter-payment');
    if (paySelect) paySelect.value = 'all';

    const searchInput = document.getElementById('orders-search-input');
    if (searchInput) searchInput.value = '';

    renderOrdersTable();
};

function getPrintStatusPillStyle(status) {
    switch (normalizeActiveOrderStatus(status)) {
        case 'Terminado':
            return 'background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35);';
        case 'Entregado':
            return 'background: rgba(148, 163, 184, 0.14); color: #94a3b8; border: 1px solid rgba(148, 163, 184, 0.3);';
        case 'Eliminado':
            return 'background: rgba(239, 68, 68, 0.14); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35);';
        case 'En Cola':
        default:
            return 'background: rgba(245, 158, 11, 0.14); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35);';
    }
}

function getPaymentStatusPillStyle(payment) {
    switch (payment) {
        case 'Seña Pagada':
            return 'background: rgba(56, 189, 248, 0.14); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.35);';
        case 'Pagado Completo':
            return 'background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35);';
        case 'Pendiente':
        default:
            return 'background: rgba(239, 68, 68, 0.14); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.32);';
    }
}

function buildOrderStatusSelectHtml(orderId, currentStatus) {
    const normalized = normalizeActiveOrderStatus(currentStatus);
    if (normalized === 'Eliminado') {
        return `<span style="padding: 4px 10px; font-size: 11.5px; font-weight: 700; border-radius: 999px; display: inline-block; ${getPrintStatusPillStyle('Eliminado')}">🗑️ Eliminado</span>`;
    }
    const statusOptions = [
        { val: 'En Cola', label: '⏳ En Cola' },
        { val: 'Terminado', label: '✅ Terminado' },
        { val: 'Entregado', label: '🚚 Entregado' }
    ];
    const pillStyle = getPrintStatusPillStyle(normalized);
    let html = `<select class="pill-select" onchange="updateOrderStatus('${orderId}', 'status', this.value)" style="padding: 4px 9px; font-size: 11.5px; font-weight: 600; width: auto; border-radius: 999px; cursor: pointer; outline: none; ${pillStyle}">`;
    statusOptions.forEach(opt => {
        const selected = normalized === opt.val ? 'selected' : '';
        html += `<option value="${opt.val}" ${selected} style="background:#0f172a; color:white;">${opt.label}</option>`;
    });
    html += `</select>`;
    return html;
}

function buildOrderPaymentSelectHtml(orderId, currentPayment) {
    const paymentOptions = [
        { val: 'Pendiente', label: '⏳ Pendiente' },
        { val: 'Seña Pagada', label: '💵 Seña Pagada' },
        { val: 'Pagado Completo', label: '✅ Pagado' }
    ];
    const pillStyle = getPaymentStatusPillStyle(currentPayment);
    let html = `<select class="pill-select" onchange="updateOrderStatus('${orderId}', 'payment', this.value)" style="padding: 4px 9px; font-size: 11.5px; font-weight: 600; width: auto; border-radius: 999px; cursor: pointer; outline: none; ${pillStyle}">`;
    paymentOptions.forEach(opt => {
        const selected = (currentPayment || 'Pendiente') === opt.val ? 'selected' : '';
        html += `<option value="${opt.val}" ${selected} style="background:#0f172a; color:white;">${opt.label}</option>`;
    });
    html += `</select>`;
    return html;
}

// --- RESUMEN SUMADO DE PRODUCTOS PENDIENTES DE ENTREGA ---
let currentPendingSummaryScope = localStorage.getItem('jf3d_pending_summary_scope') || 'all'; // 'all' | 'En Cola' | 'Terminado'
let currentPendingSummaryGroupMode = localStorage.getItem('jf3d_pending_summary_mode') || 'smart'; // 'smart' | 'exact'
let isPendingSummaryCollapsed = true; // Oculto por defecto al ingresar
let activePendingGroupFilter = null; // { key, label, orderIds: Set<string> }

window.setPendingSummaryScope = function (scope) {
    currentPendingSummaryScope = (scope === 'En Cola' || scope === 'Terminado') ? scope : 'all';
    try { localStorage.setItem('jf3d_pending_summary_scope', currentPendingSummaryScope); } catch (e) { }
    renderPendingDeliveryProductsSummary();
};

window.setPendingSummaryGroupingMode = function (mode) {
    currentPendingSummaryGroupMode = mode === 'exact' ? 'exact' : 'smart';
    try { localStorage.setItem('jf3d_pending_summary_mode', currentPendingSummaryGroupMode); } catch (e) { }
    activePendingGroupFilter = null;
    renderOrdersTable();
};

window.togglePendingProductsSummary = function () {
    isPendingSummaryCollapsed = !isPendingSummaryCollapsed;
    renderPendingDeliveryProductsSummary();
};

window.clearPendingGroupFilter = function () {
    activePendingGroupFilter = null;
    renderOrdersTable();
};

window.filterOrdersByPendingGroup = function (groupKey, groupLabel, orderIdsArr) {
    if (activePendingGroupFilter && activePendingGroupFilter.key === groupKey) {
        activePendingGroupFilter = null;
    } else {
        activePendingGroupFilter = {
            key: groupKey,
            label: groupLabel,
            orderIds: new Set(Array.isArray(orderIdsArr) ? orderIdsArr : [])
        };
        if (currentPendingSummaryScope === 'En Cola' || currentPendingSummaryScope === 'Terminado') {
            currentOrderStatusFilter = currentPendingSummaryScope;
        } else if (currentOrderStatusFilter === 'Entregado' || currentOrderStatusFilter === 'Eliminado') {
            currentOrderStatusFilter = 'all';
        }
        document.querySelectorAll('[id^="filter-order-status-"]').forEach(btn => btn.classList.remove('active'));
        const activeBtn = document.getElementById(`filter-order-status-${currentOrderStatusFilter}`);
        if (activeBtn) activeBtn.classList.add('active');
    }
    renderOrdersTable();
};

function splitCompositeOrderItem(title, qty) {
    const clean = String(title || '').trim();
    if (!clean.includes('/')) return [{ title: clean, qty }];

    const parts = clean.split('/').map(p => p.trim()).filter(Boolean);
    if (parts.length < 2) return [{ title: clean, qty }];

    // Only split when EVERY segment explicitly starts with "<qty> <product noun>" (e.g. "1 Vaso Gallina River / 1 Vaso Independiente 750 Ml")
    const productHeadRegex = /^(\d+)\s+(vaso|chop|jarra|chuc?ky|generala|gancho|llavero|maceta|porta|soporte|kit|ajedrez|abanico|arbol|papa|reno|muneco|conejo|estadio|estuche|adorno|topper|caramelera|qr)\b(.+)$/i;
    const parsedParts = [];
    let sumPartQty = 0;

    for (const part of parts) {
        const normPart = normalizeSearchStr(part);
        const m = normPart.match(productHeadRegex);
        if (!m) return [{ title: clean, qty }];
        const pQty = Math.max(1, parseInt(m[1], 10) || 1);
        const origWithoutNum = part.replace(/^\d+\s+/, '').trim();
        parsedParts.push({ title: origWithoutNum, qty: pQty });
        sumPartQty += pQty;
    }

    if (sumPartQty === qty) {
        return parsedParts;
    }
    return [{ title: clean, qty }];
}

function resolveProductGroupInfo(rawTitle, internalList) {
    const cleanTitle = String(rawTitle || '').trim();
    const norm = normalizeSearchStr(cleanTitle).replace(/\s+/g, ' ');
    const list = Array.isArray(internalList) ? internalList : [];

    if (currentPendingSummaryGroupMode === 'exact') {
        const exactProd = list.find(p => p.title && normalizeSearchStr(p.title) === norm);
        return {
            key: `exact:${norm}`,
            label: exactProd ? exactProd.title : cleanTitle,
            imageSrc: exactProd?.imageSrc || ''
        };
    }

    const findCatalogImage = (matcherFn) => {
        const found = list.find(p => p && p.title && p.imageSrc && matcherFn(normalizeSearchStr(p.title)));
        return found ? found.imageSrc : '';
    };

    // Reglas inteligentes de Modelo Base (agrupa colores, nombres, clubes, medidas y variaciones menores)
    const familyRules = [
        {
            key: 'vaso_botella_cortada',
            label: 'Vaso Botella Cortada',
            test: (s) => /\b(vaso|chop)\b.*\bbotella\b/.test(s) || /\bbotella\s+cort(a|ada)\b/.test(s),
            imgMatch: (s) => s.includes('botella') && (s.includes('cortada') || s.includes('chop') || s.includes('vaso'))
        },
        {
            key: 'vaso_mono_fernetero',
            label: 'Vaso Mono Fernetero / Chop',
            test: (s) => /\bmono\s*(fernetero|chop)\b/.test(s) || /\bvaso\s+mono\b/.test(s),
            imgMatch: (s) => s.includes('mono') && (s.includes('chop') || s.includes('fernetero'))
        },
        {
            key: 'vaso_gallina',
            label: 'Vaso Gallina',
            test: (s) => (/\b(vaso|chop)\b/.test(s) && /\bgallina\b/.test(s)) || /\bgallina\s+chop\b/.test(s),
            imgMatch: (s) => s.includes('gallina') && (s.includes('chop') || s.includes('vaso'))
        },
        {
            key: 'chucky',
            label: 'Chucky',
            test: (s) => /\bchuc?ky\b/.test(s),
            imgMatch: (s) => /chuc?ky/.test(s)
        },
        {
            key: 'vaso_jarra',
            label: 'Vaso Jarra',
            test: (s) => /\bjarra\b/.test(s),
            imgMatch: (s) => s.includes('jarra')
        },
        {
            key: 'vaso_fernetero',
            label: 'Vaso Fernetero',
            test: (s) => /\bvaso\s+fernetero\b/.test(s),
            imgMatch: (s) => s.includes('fernetero')
        },
        {
            key: 'generala',
            label: 'Generala',
            test: (s) => /\bgenerala\b/.test(s),
            imgMatch: (s) => s.includes('generala')
        },
        {
            key: 'gancho_dental',
            label: 'Gancho Dental',
            test: (s) => /\bgancho\s+dental\b/.test(s),
            imgMatch: (s) => s.includes('gancho dental')
        },
        {
            key: 'ajedrez',
            label: 'Ajedrez',
            test: (s) => /\bajedrez\b/.test(s),
            imgMatch: (s) => s.includes('ajedrez')
        },
        {
            key: 'porta_lapiz',
            label: 'Porta Lápiz',
            test: (s) => /\bporta\s*lapiz\b|\bportalapiz\b/.test(s),
            imgMatch: (s) => s.includes('lapiz')
        },
        {
            key: 'juego_montessori',
            label: 'Juego Montessori',
            test: (s) => /\bmontessori\b|\bmonstessori\b/.test(s),
            imgMatch: (s) => s.includes('montessori') || s.includes('monstessori')
        },
        {
            key: 'adorno_sorbete',
            label: 'Adorno Sorbete',
            test: (s) => /\badorno\s+sorbete\b/.test(s),
            imgMatch: (s) => s.includes('adorno sorbete')
        },
        {
            key: 'llavero_margarita',
            label: 'Llavero Margarita Abrelata',
            test: (s) => /\bllavero\s+margarita\b/.test(s),
            imgMatch: (s) => s.includes('llavero margarita')
        },
        {
            key: 'kit_sensorial',
            label: 'Kit Sensorial',
            test: (s) => /\bkit\s+sensorial\b/.test(s),
            imgMatch: (s) => s.includes('kit sensorial')
        },
        {
            key: 'conejo_dispenser',
            label: 'Conejo Dispenser de Algodón',
            test: (s) => /\bconejo\s+dispenser\b/.test(s),
            imgMatch: (s) => s.includes('conejo dispenser')
        },
        {
            key: 'qr_rm_joyas',
            label: 'QR RM Joyas',
            test: (s) => /\bqr\s+rm\s+joyas\b/.test(s),
            imgMatch: (s) => s.includes('qr rm joyas')
        },
        {
            key: 'abanico_libelula',
            label: 'Abanico Libélula',
            test: (s) => /\babanico\s+libelula\b/.test(s),
            imgMatch: (s) => s.includes('abanico')
        },
        {
            key: 'pack_navidad',
            label: 'Pack Navidad (Árbol / Papá Noel / Reno)',
            test: (s) => /\barbol(ito)?\s+navidad\b/.test(s) && (/\bpapa\s+noel\b/.test(s) || /\breno\b/.test(s)),
            imgMatch: (s) => s.includes('arbol navidad') || s.includes('papa noel')
        }
    ];

    for (const rule of familyRules) {
        if (rule.test(norm)) {
            return {
                key: `family:${rule.key}`,
                label: rule.label,
                imageSrc: findCatalogImage(rule.imgMatch)
            };
        }
    }

    // Dinámico: si contiene el nombre completo de algún producto del Catálogo Interno (del más largo al más corto)
    const sortedCatalog = [...list]
        .filter(p => p && p.title && normalizeSearchStr(p.title).length >= 5)
        .sort((a, b) => b.title.length - a.title.length);

    for (const prod of sortedCatalog) {
        const catNorm = normalizeSearchStr(prod.title);
        if (norm === catNorm || norm.startsWith(catNorm + ' ') || norm.includes(catNorm)) {
            return {
                key: `cat:${catNorm}`,
                label: prod.title,
                imageSrc: prod.imageSrc || ''
            };
        }
    }

    // Limpieza genérica para otros productos personalizados (quita medidas 500ml/750ml/1L al final)
    const cleanedDisplay = cleanTitle
        .replace(/\b\d+\s*(ml|l|lt|lts|cm|mm)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim() || cleanTitle;
    const cleanedKey = normalizeSearchStr(cleanedDisplay);

    return {
        key: `custom:${cleanedKey}`,
        label: cleanedDisplay,
        imageSrc: ''
    };
}

function extractOrderLineItemsForSummary(order) {
    const rawResult = [];
    if (!order) return rawResult;

    if (Array.isArray(order.items) && order.items.length > 0) {
        const regularItems = order.items.filter(it => it && !it.isCustomOptional && !it.isPersonalization && !it.isExtraCost && String(it.title || '').trim());
        if (regularItems.length > 0) {
            regularItems.forEach(it => {
                rawResult.push({
                    title: String(it.title).trim(),
                    qty: Math.max(1, parseInt(it.quantity || 1, 10) || 1)
                });
            });
        }
    }

    if (rawResult.length === 0 && Array.isArray(order.products) && order.products.length > 0) {
        order.products.forEach(rawStr => {
            const str = String(rawStr || '').trim();
            if (!str) return;
            const m = str.match(/^(\d+)x\s+(.+)$/i);
            if (m) {
                rawResult.push({
                    title: m[2].trim(),
                    qty: Math.max(1, parseInt(m[1], 10) || 1)
                });
            } else {
                const fallbackQty = (order.products.length === 1 && Number(order.quantity) > 1)
                    ? Math.max(1, parseInt(order.quantity, 10) || 1)
                    : 1;
                rawResult.push({
                    title: str,
                    qty: fallbackQty
                });
            }
        });
    } else if (rawResult.length === 0 && order.customProduct && String(order.customProduct).trim()) {
        rawResult.push({
            title: String(order.customProduct).trim(),
            qty: Math.max(1, parseInt(order.quantity || 1, 10) || 1)
        });
    }

    // En modo inteligente, separar pedidos combinados tipo "1 Vaso Gallina River / 1 Vaso Independiente 750 Ml"
    if (currentPendingSummaryGroupMode === 'smart') {
        const expanded = [];
        rawResult.forEach(it => {
            splitCompositeOrderItem(it.title, it.qty).forEach(sub => expanded.push(sub));
        });
        return expanded;
    }

    return rawResult;
}

window.renderPendingDeliveryProductsSummary = function (activeOrdersOverride) {
    const grid = document.getElementById('orders-pending-products-grid');
    const bodyEl = document.getElementById('orders-pending-products-body');
    const toggleBtn = document.getElementById('btn-toggle-pending-summary');
    if (!grid) return;

    // Sync grouping mode buttons active state
    const btnModeSmart = document.getElementById('btn-pending-mode-smart');
    const btnModeExact = document.getElementById('btn-pending-mode-exact');
    if (btnModeSmart) btnModeSmart.classList.toggle('active', currentPendingSummaryGroupMode === 'smart');
    if (btnModeExact) btnModeExact.classList.toggle('active', currentPendingSummaryGroupMode === 'exact');

    // Sync scope buttons active state
    const btnAll = document.getElementById('btn-pending-scope-all');
    const btnCola = document.getElementById('btn-pending-scope-cola');
    const btnTerm = document.getElementById('btn-pending-scope-terminado');
    if (btnAll) btnAll.classList.toggle('active', currentPendingSummaryScope === 'all');
    if (btnCola) btnCola.classList.toggle('active', currentPendingSummaryScope === 'En Cola');
    if (btnTerm) btnTerm.classList.toggle('active', currentPendingSummaryScope === 'Terminado');

    if (bodyEl) bodyEl.style.display = isPendingSummaryCollapsed ? 'none' : 'block';
    if (toggleBtn) toggleBtn.textContent = isPendingSummaryCollapsed ? '▸ Ver detalle' : '▾ Ocultar detalle';

    const activeOrders = Array.isArray(activeOrdersOverride)
        ? activeOrdersOverride
        : (appState.orders || []).filter(o => !isOrderDeleted(o));

    const pendingOrders = activeOrders.filter(o => {
        const st = normalizeActiveOrderStatus(o.status);
        return st === 'En Cola' || st === 'Terminado';
    });

    const internalList = appState.internalProducts || [];
    const groupedMap = new Map();

    let totalUnitsAll = 0;
    let totalUnitsCola = 0;
    let totalUnitsTerminado = 0;

    pendingOrders.forEach(order => {
        const st = normalizeActiveOrderStatus(order.status);
        const lineItems = extractOrderLineItemsForSummary(order);

        lineItems.forEach(it => {
            const qty = it.qty;
            totalUnitsAll += qty;
            if (st === 'En Cola') totalUnitsCola += qty;
            else if (st === 'Terminado') totalUnitsTerminado += qty;

            // Respect scope filter for the per-product breakdown cards
            if (currentPendingSummaryScope !== 'all' && st !== currentPendingSummaryScope) {
                return;
            }

            const groupInfo = resolveProductGroupInfo(it.title, internalList);
            if (!groupInfo || !groupInfo.key) return;

            let entry = groupedMap.get(groupInfo.key);
            if (!entry) {
                entry = {
                    key: groupInfo.key,
                    title: groupInfo.label,
                    imageSrc: groupInfo.imageSrc || '',
                    totalQty: 0,
                    colaQty: 0,
                    terminadoQty: 0,
                    orderIds: new Set(),
                    variants: []
                };
                groupedMap.set(groupInfo.key, entry);
            }

            entry.totalQty += qty;
            if (st === 'En Cola') entry.colaQty += qty;
            else if (st === 'Terminado') entry.terminadoQty += qty;
            entry.orderIds.add(order.id);
            entry.variants.push(`• ${qty}x ${it.title} (${order.clientName || 'Cliente'})`);
        });
    });

    const elTotal = document.getElementById('pending-summary-total-units');
    const elCola = document.getElementById('pending-summary-cola-units');
    const elTerm = document.getElementById('pending-summary-terminado-units');
    const elOrdersCnt = document.getElementById('pending-summary-orders-count');

    if (elTotal) elTotal.textContent = `${totalUnitsAll} u. totales`;
    if (elCola) elCola.textContent = `⏳ En Cola: ${totalUnitsCola} u.`;
    if (elTerm) elTerm.textContent = `✅ Terminados: ${totalUnitsTerminado} u.`;
    if (elOrdersCnt) elOrdersCnt.textContent = `(${pendingOrders.length} ${pendingOrders.length === 1 ? 'pedido' : 'pedidos'})`;

    const groupedList = Array.from(groupedMap.values()).sort((a, b) => b.totalQty - a.totalQty || a.title.localeCompare(b.title, 'es'));

    // Keep activePendingGroupFilter synced with latest orderIds if still active
    if (activePendingGroupFilter) {
        const refreshed = groupedMap.get(activePendingGroupFilter.key);
        if (refreshed) {
            activePendingGroupFilter.orderIds = refreshed.orderIds;
            activePendingGroupFilter.label = refreshed.title;
        }
    }

    if (groupedList.length === 0) {
        const emptyText = pendingOrders.length === 0
            ? '🎉 ¡Excelente! No te quedan productos pendientes de entrega.'
            : `No hay productos pendientes en el estado "${currentPendingSummaryScope}".`;
        grid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: var(--text-secondary); font-size: 12.5px; padding: 12px; background: rgba(10, 12, 16, 0.45); border: 1px dashed var(--border-color); border-radius: 8px;">
                ${emptyText}
            </div>
        `;
        return;
    }

    grid.innerHTML = '';
    groupedList.forEach(item => {
        const isFiltered = activePendingGroupFilter && activePendingGroupFilter.key === item.key;
        const ordersCount = item.orderIds.size;
        const thumbHtml = item.imageSrc
            ? `<img src="${item.imageSrc}" alt="${item.title}" style="width: 34px; height: 34px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color); flex-shrink: 0;">`
            : `<div style="width: 34px; height: 34px; border-radius: 6px; background: rgba(56, 189, 248, 0.1); border: 1px solid rgba(56, 189, 248, 0.25); display: flex; align-items: center; justify-content: center; font-size: 15px; flex-shrink: 0;">📦</div>`;

        const breakdownParts = [];
        if (item.colaQty > 0) breakdownParts.push(`<span style="color:#fbbf24;">⏳ ${item.colaQty}</span>`);
        if (item.terminadoQty > 0) breakdownParts.push(`<span style="color:#34d399;">✅ ${item.terminadoQty}</span>`);
        breakdownParts.push(`<span>${ordersCount} ${ordersCount === 1 ? 'ped.' : 'peds.'}</span>`);

        const card = document.createElement('div');
        const orderIdsArr = Array.from(item.orderIds);
        card.onclick = () => filterOrdersByPendingGroup(item.key, item.title, orderIdsArr);
        card.title = `Clic para ver los ${ordersCount} pedido(s) de "${item.title}":\n${item.variants.join('\n')}`;
        card.style.cssText = `
            display: flex; align-items: center; justify-content: space-between; gap: 10px;
            padding: 8px 11px; border-radius: 9px; cursor: pointer; transition: all 0.18s ease;
            background: ${isFiltered ? 'rgba(0, 153, 255, 0.2)' : 'rgba(10, 12, 16, 0.7)'};
            border: 1px solid ${isFiltered ? 'rgba(56, 189, 248, 0.8)' : 'var(--border-color)'};
        `;
        card.innerHTML = `
            <div style="display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1;">
                ${thumbHtml}
                <div style="min-width: 0; flex: 1;">
                    <strong style="font-size: 12.5px; color: var(--text-primary); display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.title}</strong>
                    <div style="font-size: 11px; color: var(--text-secondary); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 2px;">
                        ${breakdownParts.join(' • ')}
                    </div>
                </div>
            </div>
            <div style="text-align: right; flex-shrink: 0;">
                <span style="display: inline-block; font-size: 14px; font-weight: 800; color: #38bdf8; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.3); padding: 3px 9px; border-radius: 8px;">
                    ${item.totalQty} u.
                </span>
            </div>
        `;
        grid.appendChild(card);
    });
};

window.renderOrdersTable = function () {
    const tbody = document.getElementById('orders-table-body');
    const cardsGrid = document.getElementById('orders-cards-grid');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (cardsGrid) cardsGrid.innerHTML = '';

    // Ensure current view mode visibility matches state
    setOrdersViewMode(currentOrdersViewMode);

    const allOrders = appState.orders || [];
    const activeOrdersList = allOrders.filter(o => !isOrderDeleted(o));
    const deletedOrdersList = allOrders.filter(o => isOrderDeleted(o));

    // Update pending delivery products summary card
    renderPendingDeliveryProductsSummary(activeOrdersList);

    // Update status tab counters
    const setCounter = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    setCounter('count-order-all', activeOrdersList.length);
    setCounter('count-order-cola', activeOrdersList.filter(o => normalizeActiveOrderStatus(o.status) === 'En Cola').length);
    setCounter('count-order-terminado', activeOrdersList.filter(o => normalizeActiveOrderStatus(o.status) === 'Terminado').length);
    setCounter('count-order-entregado', activeOrdersList.filter(o => normalizeActiveOrderStatus(o.status) === 'Entregado').length);
    setCounter('count-order-eliminado', deletedOrdersList.length);

    const paymentFilter = document.getElementById('orders-filter-payment')?.value || 'all';
    const rawSearch = (document.getElementById('orders-search-input')?.value || '').trim();
    const searchQuery = normalizeSearchStr(rawSearch);
    const isViewingTrash = currentOrderStatusFilter === 'Eliminado';

    const resetBtn = document.getElementById('btn-reset-orders-filters');
    if (resetBtn) {
        const hasActiveFilter = currentOrderStatusFilter !== 'all' || paymentFilter !== 'all' || rawSearch.length > 0 || !!activePendingGroupFilter;
        resetBtn.style.display = hasActiveFilter ? 'inline-flex' : 'none';
    }

    const groupBanner = document.getElementById('orders-active-group-banner');
    const groupBannerText = document.getElementById('orders-active-group-text');
    if (groupBanner && groupBannerText) {
        if (activePendingGroupFilter) {
            groupBannerText.textContent = `📦 Filtrado por modelo: ${activePendingGroupFilter.label} (${activePendingGroupFilter.orderIds.size} ${activePendingGroupFilter.orderIds.size === 1 ? 'pedido' : 'pedidos'})`;
            groupBanner.style.display = 'flex';
        } else {
            groupBanner.style.display = 'none';
        }
    }

    if (!isViewingTrash && activeOrdersList.length === 0) {
        const emptyMsg = 'No hay pedidos activos en el sistema. Haz clic en "Nuevo Pedido" para comenzar.';
        tbody.innerHTML = `
            <tr>
                <td colspan="10" style="text-align:center;color:var(--text-secondary);padding:40px;">${emptyMsg}</td>
            </tr>
        `;
        if (cardsGrid) {
            cardsGrid.innerHTML = `<div style="grid-column: 1 / -1; text-align:center; color:var(--text-secondary); padding:40px; border:1px dashed var(--border-color); border-radius:10px;">${emptyMsg}</div>`;
        }
        return;
    }

    const filteredOrders = allOrders.filter(order => {
        const deleted = isOrderDeleted(order);
        if (isViewingTrash) {
            if (!deleted) return false;
        } else {
            if (deleted) return false;
            const orderStatus = normalizeActiveOrderStatus(order.status);
            if (currentOrderStatusFilter !== 'all' && orderStatus !== currentOrderStatusFilter) {
                return false;
            }
        }

        if (activePendingGroupFilter && !activePendingGroupFilter.orderIds.has(order.id)) {
            return false;
        }

        const orderPayment = order.payment || 'Pendiente';
        if (paymentFilter !== 'all' && orderPayment !== paymentFilter) {
            return false;
        }
        if (searchQuery) {
            const idText = normalizeSearchStr(`#${(order.id || '').slice(-4)}`);
            const clientText = normalizeSearchStr(order.clientName || '');
            const prodsText = normalizeSearchStr(Array.isArray(order.products) ? order.products.join(' ') : (order.products || ''));
            const persText = normalizeSearchStr(getOrderPersonalizationText(order));
            if (!idText.includes(searchQuery) && !clientText.includes(searchQuery) && !prodsText.includes(searchQuery) && !persText.includes(searchQuery)) {
                return false;
            }
        }
        return true;
    });

    if (filteredOrders.length === 0) {
        const noMatchMsg = isViewingTrash
            ? '🗑️ No hay pedidos en la papelera de eliminados.'
            : 'No se encontraron pedidos para los filtros seleccionados.';
        tbody.innerHTML = `
            <tr>
                <td colspan="10" style="text-align:center;color:var(--text-secondary);padding:36px;">${noMatchMsg}</td>
            </tr>
        `;
        if (cardsGrid) {
            cardsGrid.innerHTML = `<div style="grid-column: 1 / -1; text-align:center; color:var(--text-secondary); padding:36px; border:1px dashed var(--border-color); border-radius:10px;">${noMatchMsg}</div>`;
        }
        return;
    }

    const sortSelect = document.getElementById('orders-sort-select');
    if (sortSelect && currentOrdersSort && Array.from(sortSelect.options).some(o => o.value === currentOrdersSort)) {
        sortSelect.value = currentOrdersSort;
    }

    const sortedOrders = sortOrdersList(filteredOrders);

    sortedOrders.forEach(order => {
        const deleted = isOrderDeleted(order);
        const statusSelectHtml = buildOrderStatusSelectHtml(order.id, deleted ? 'Eliminado' : order.status);
        const paymentSelectHtml = buildOrderPaymentSelectHtml(order.id, order.payment);

        let formattedOrderDate = 'Sin fecha';
        const rawOrderDate = order.orderDate || (order.id && !isNaN(parseInt(order.id.replace('order_', ''))) ? new Date(parseInt(order.id.replace('order_', ''))).toISOString().split('T')[0] : order.date);
        if (rawOrderDate) {
            const p = rawOrderDate.split('-');
            if (p.length === 3) formattedOrderDate = `${p[2]}/${p[1]}/${p[0]}`;
            else formattedOrderDate = rawOrderDate;
        }

        let formattedDeliveryDate = 'Sin fecha';
        const rawDeliveryDate = order.deliveryDate || order.date;
        if (rawDeliveryDate) {
            const p = rawDeliveryDate.split('-');
            if (p.length === 3) formattedDeliveryDate = `${p[2]}/${p[1]}/${p[0]}`;
            else formattedDeliveryDate = rawDeliveryDate;
        }

        const quantity = Number(order.quantity || (order.products ? order.products.length : 1)) || 1;
        const finalPrice = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
        const productsListText = Array.isArray(order.products) ? order.products.join(', ') : (order.products || '');
        const customProductText = getOrderPersonalizationText(order);
        const showSeparateCustomBadge = customProductText && productsListText.toLowerCase() !== customProductText.toLowerCase() && !productsListText.toLowerCase().includes(customProductText.toLowerCase());
        const customTableSubHtml = showSeparateCustomBadge
            ? `<div style="font-size:11px; color:#c084fc; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${customProductText}">🎨 ${customProductText}</div>`
            : '';
        const customCardSubHtml = showSeparateCustomBadge
            ? `<div style="font-size:11.5px; color:#e9d5ff; background:rgba(168,85,247,0.1); border:1px dashed rgba(192,132,252,0.35); border-radius:6px; padding:5px 9px; margin-top:-4px;">🎨 <strong>Personalización:</strong> ${customProductText}</div>`
            : '';
        const prodImgSrc = findOrderProductImage(order);
        const thumbHtml = prodImgSrc
            ? `<img src="${prodImgSrc}" alt="Producto" style="width:28px; height:28px; object-fit:cover; border-radius:6px; border:1px solid var(--border-color); flex-shrink:0;">`
            : `<span style="width:28px; height:28px; border-radius:6px; background:rgba(255,255,255,0.06); border:1px solid var(--border-color); display:inline-flex; align-items:center; justify-content:center; font-size:13px; flex-shrink:0;">📦</span>`;

        const actionsButtonsHtml = deleted
            ? `
                <button class="btn btn-secondary btn-small" onclick="openViewOrderModal('${order.id}')" style="background:rgba(0,153,255,0.1); color:var(--jf-blue); border:1px solid rgba(0,153,255,0.35); width:auto; padding:4px 9px; font-size:11.5px; font-weight:600;" title="Ver ficha completa del pedido eliminado">
                    👁️ Ver Ficha
                </button>
                <button class="btn btn-secondary btn-small" onclick="restoreDeletedOrder('${order.id}')" style="background:rgba(16,185,129,0.12); color:#34d399; border:1px solid rgba(16,185,129,0.35); width:auto; padding:4px 9px; font-size:11.5px; font-weight:600;" title="Restaurar pedido a la lista activa">
                    ♻️ Restaurar
                </button>
                <button class="btn btn-secondary btn-small" onclick="permanentlyDeleteOrder('${order.id}')" style="background:transparent; color:var(--danger); border:1px solid rgba(239,68,68,0.3); width:auto; padding:4px 8px; font-size:11px;" title="Eliminar definitivamente de la base de datos">
                    ❌ Borrar Definitivo
                </button>
            `
            : `
                <button class="btn btn-secondary btn-small" onclick="openViewOrderModal('${order.id}')" style="background:rgba(0,153,255,0.1); color:var(--jf-blue); border:1px solid rgba(0,153,255,0.35); width:auto; padding:4px 9px; font-size:11.5px; font-weight:600;" title="Ver ficha completa del pedido">
                    👁️ Ver
                </button>
                <button class="btn btn-secondary btn-small" onclick="shareOrderWhatsApp('${order.id}')" style="background:rgba(37,211,102,0.08); color:#25D366; border:1px solid rgba(37,211,102,0.3); width:auto; padding:4px 7px;" title="Enviar o reenviar resumen por WhatsApp">
                    📲
                </button>
                <button class="btn btn-secondary btn-small" onclick="openEditOrderModal('${order.id}')" style="width:auto; padding:4px 7px;" title="Editar pedido">
                    ✏️
                </button>
                <button class="btn btn-secondary btn-small" onclick="deleteOrder('${order.id}')" style="background:transparent; color:var(--danger); border:1px solid rgba(239,68,68,0.25); width:auto; padding:4px 7px;" title="Mover pedido a Eliminados">
                    🗑️
                </button>
            `;

        // 1. Render Compact Table Row (Option 1)
        const finInfo = getOrderFinancialBreakdown(order);
        const extraCostInfo = getOrderExtraCostInfo(order);
        const extraCostSubBadge = extraCostInfo.total > 0
            ? `<div style="font-size:10.5px; color:#fbbf24; margin-top:2px;" title="${extraCostInfo.desc || 'Costo extra / accesorios'}">🧩 Extra: $ ${extraCostInfo.total.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}${extraCostInfo.desc ? ` (${extraCostInfo.desc})` : ''}</div>`
            : '';
        const depositSubBadge = order.payment === 'Seña Pagada'
            ? `<div style="font-size:10.5px; color:#38bdf8; margin-top:2px; cursor:pointer;" onclick="openOrderCashAdjustModal('${order.id}')" title="Clic para ajustar monto de seña">Seña: $ ${finInfo.collectedAmount.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} • Resta: $ ${finInfo.pendingAmount.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} ✏️</div>`
            : '';

        const tr = document.createElement('tr');
        if (deleted) tr.style.opacity = '0.82';
        tr.innerHTML = `
            <td style="white-space:nowrap;"><strong>#${order.id.slice(-4)}</strong></td>
            <td style="white-space:nowrap; font-size:12px; color:var(--text-secondary);">📅 ${formattedOrderDate}</td>
            <td><strong style="color:var(--text-primary); font-size:13px;">${order.clientName}</strong></td>
            <td style="max-width:220px;" title="${productsListText}${showSeparateCustomBadge ? ' | Opcional: ' + customProductText : ''}">
                <div style="display:flex; align-items:center; gap:8px;">
                    ${thumbHtml}
                    <div style="min-width:0; flex:1;">
                        <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:12.5px; display:block;">${productsListText}</span>
                        ${customTableSubHtml}
                    </div>
                </div>
            </td>
            <td style="text-align: center;">
                <span class="badge" style="background:rgba(255,255,255,0.08); font-weight:700; font-size:12px; padding:3px 9px; border-radius:12px;">${quantity}</span>
            </td>
            <td style="text-align: right; white-space:nowrap;">
                <strong style="color:var(--success); font-size:13.5px;">$ ${finalPrice.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                ${depositSubBadge}
                ${extraCostSubBadge}
            </td>
            <td style="white-space:nowrap; font-size:12px; color:var(--text-secondary);">🚚 ${formattedDeliveryDate}</td>
            <td style="white-space:nowrap;">${statusSelectHtml}</td>
            <td style="white-space:nowrap;">${paymentSelectHtml}</td>
            <td style="text-align: center; white-space:nowrap;">
                <div style="display:inline-flex; gap:5px; align-items:center;">
                    ${actionsButtonsHtml}
                </div>
            </td>
        `;
        tbody.appendChild(tr);

        // 2. Render Visual Card (Option 2 - Default)
        if (cardsGrid) {
            const card = document.createElement('div');
            const borderCol = deleted ? 'rgba(239, 68, 68, 0.3)' : 'var(--border-color)';
            card.style.cssText = `background: rgba(15, 18, 25, 0.75); border: 1px solid ${borderCol}; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px; transition: border-color 0.2s;`;
            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
                    <div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="font-size:11.5px; font-family:monospace; font-weight:700; padding:2px 7px; border-radius:6px; background:rgba(255,255,255,0.07); color:var(--text-secondary);">#${order.id.slice(-4)}</span>
                            <strong style="font-size:14.5px; color:var(--text-primary);">${order.clientName}</strong>
                        </div>
                        <div style="font-size:11.5px; color:var(--text-secondary); margin-top:5px;">
                            📅 Pedido: ${formattedOrderDate} &nbsp;➔&nbsp; 🚚 Entrega: <strong style="color:var(--text-primary);">${formattedDeliveryDate}</strong>
                        </div>
                    </div>
                    <div style="text-align:right; flex-shrink:0;">
                        <span style="font-size:10.5px; color:var(--text-secondary); display:block;">Valor a Cobrar</span>
                        <strong style="font-size:15.5px; color:var(--success);">$ ${finalPrice.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                        ${depositSubBadge}
                        ${extraCostSubBadge}
                    </div>
                </div>

                <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; background:rgba(10,12,16,0.65); border:1px solid var(--border-color); border-radius:8px; padding:9px 11px;">
                    <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
                        ${thumbHtml}
                        <span style="font-size:12.5px; font-weight:500; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${productsListText}">${productsListText}</span>
                    </div>
                    <span class="badge" style="background:rgba(255,255,255,0.08); font-weight:700; font-size:11.5px; padding:3px 9px; border-radius:999px; flex-shrink:0;">${quantity} u.</span>
                </div>
                ${customCardSubHtml}

                <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; padding-top:10px; border-top:1px solid rgba(255,255,255,0.07);">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        ${statusSelectHtml}
                        ${paymentSelectHtml}
                    </div>
                    <div style="display:flex; align-items:center; gap:5px; margin-left:auto;">
                        ${actionsButtonsHtml}
                    </div>
                </div>
            `;
            cardsGrid.appendChild(card);
        }
    });
};

window.openViewOrderModal = function (orderId) {
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;

    const modal = document.getElementById('modal-view-order');
    const titleEl = document.getElementById('view-order-modal-title');
    const bodyEl = document.getElementById('view-order-modal-body');
    const btnEdit = document.getElementById('view-order-btn-edit');
    const btnWa = document.getElementById('view-order-btn-whatsapp');
    if (!modal || !bodyEl) return;

    if (titleEl) {
        titleEl.textContent = `Ficha del Pedido #${order.id.slice(-4)} — ${order.clientName}`;
    }
    if (btnEdit) {
        btnEdit.onclick = () => {
            closeViewOrderModal();
            openEditOrderModal(order.id);
        };
    }
    if (btnWa) {
        btnWa.onclick = () => {
            shareOrderWhatsApp(order.id);
        };
    }

    const rawOrderDate = order.orderDate || (order.id && !isNaN(parseInt(order.id.replace('order_', ''))) ? new Date(parseInt(order.id.replace('order_', ''))).toISOString().split('T')[0] : order.date);
    const formattedOrderDate = formatDateDisplay(rawOrderDate);
    const formattedDeliveryDate = formatDateDisplay(order.deliveryDate || order.date);

    const quantity = Number(order.quantity || (order.products ? order.products.length : 1)) || 1;
    const finalPrice = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const suggestedTotal = Number(order.suggestedTotalPrice !== undefined ? order.suggestedTotalPrice : finalPrice);
    const suggestedUnit = Number(order.suggestedUnitPrice !== undefined ? order.suggestedUnitPrice : (quantity > 0 ? (suggestedTotal / quantity) : 0));
    const diff = finalPrice - suggestedTotal;

    let diffBadgeHtml = `<span style="color:var(--text-secondary); font-size:11.5px;">Igual al precio sugerido</span>`;
    if (Math.abs(diff) >= 0.01) {
        if (diff < 0) {
            diffBadgeHtml = `<span style="color:#fbbf24; font-size:11.5px; font-weight:600;">Descuento aplicado: - $ ${Math.abs(diff).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>`;
        } else {
            diffBadgeHtml = `<span style="color:#38bdf8; font-size:11.5px; font-weight:600;">Adicional sobre sugerido: + $ ${diff.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>`;
        }
    }

    // Build detailed items breakdown
    const internalList = appState.internalProducts || [];
    const itemsToDisplay = [];
    const customProductText = getOrderPersonalizationText(order);
    const extraInfo = getOrderExtraCostInfo(order);

    if (Array.isArray(order.items) && order.items.length > 0) {
        order.items.forEach(it => {
            if (!it || it.isCustomOptional || it.isPersonalization || it.isExtraCost) return;
            const matchProd = internalList.find(p => p.title && it.title && p.title.trim().toLowerCase() === it.title.trim().toLowerCase());
            itemsToDisplay.push({
                title: it.title || 'Producto',
                qty: Number(it.quantity || 1),
                unitSug: Number(it.unitSuggestedPrice !== undefined ? it.unitSuggestedPrice : (matchProd?.suggestedPrice || suggestedUnit)),
                weightGrams: Number(it.weightGrams || (matchProd?.weightGrams ? matchProd.weightGrams * (it.quantity || 1) : 0)),
                imageSrc: matchProd?.imageSrc || ''
            });
        });
    } else if (Array.isArray(order.products) && order.products.length > 0) {
        order.products.forEach(rawStr => {
            const str = String(rawStr || '').trim();
            const m = str.match(/^(\d+)x\s+(.+)$/i);
            const qty = m ? parseInt(m[1], 10) : 1;
            const title = m ? m[2].trim() : str;
            const matchProd = internalList.find(p => p.title && p.title.trim().toLowerCase() === title.toLowerCase());
            itemsToDisplay.push({
                title,
                qty,
                unitSug: Number(matchProd?.suggestedPrice || suggestedUnit),
                weightGrams: Number(matchProd?.weightGrams ? matchProd.weightGrams * qty : 0),
                imageSrc: matchProd?.imageSrc || ''
            });
        });
    }

    const customNoteSectionHtml = customProductText
        ? `
            <!-- Personalización / Detalles del Pedido -->
            <div style="background: rgba(168, 85, 247, 0.1); border: 1px dashed rgba(192, 132, 252, 0.45); border-radius: 8px; padding: 10px 12px;">
                <span style="font-size: 11px; text-transform: uppercase; color: #c084fc; font-weight: 700; letter-spacing: 0.4px; display: block; margin-bottom: 3px;">🎨 Personalización / Detalles del Pedido</span>
                <div style="font-size: 13px; color: var(--text-primary); font-weight: 500; white-space: pre-wrap;">${customProductText}</div>
            </div>
        `
        : '';

    const extraCostSectionHtml = (extraInfo.total > 0 || extraInfo.desc)
        ? `
            <!-- Costo Extra / Accesorios Comprados Aparte -->
            <div style="background: rgba(245, 158, 11, 0.09); border: 1px dashed rgba(245, 158, 11, 0.4); border-radius: 8px; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <div>
                    <span style="font-size: 11px; text-transform: uppercase; color: #fbbf24; font-weight: 700; letter-spacing: 0.4px; display: block; margin-bottom: 2px;">🧩 Costo Extra / Accesorios</span>
                    <div style="font-size: 13px; color: var(--text-primary); font-weight: 500;">${extraInfo.desc || 'Insumo / accesorio adicional'}${extraInfo.mode === 'per_unit' ? ` <span style="font-size:11px; color:var(--text-secondary);">(${quantity} × $ ${extraInfo.amount.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</span>` : ''}</div>
                </div>
                <strong style="font-size: 14.5px; color: #fbbf24;">$ ${extraInfo.total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
        `
        : '';

    let itemsRowsHtml = '';
    itemsToDisplay.forEach(it => {
        const subTotal = it.qty * it.unitSug;
        const thumb = it.imageSrc
            ? `<img src="${it.imageSrc}" alt="${it.title}" style="width:38px; height:38px; object-fit:cover; border-radius:6px; border:1px solid var(--border-color); flex-shrink:0;">`
            : `<div style="width:38px; height:38px; border-radius:6px; background:rgba(255,255,255,0.06); border:1px solid var(--border-color); display:flex; align-items:center; justify-content:center; font-size:15px; flex-shrink:0;">📦</div>`;
        itemsRowsHtml += `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 10px; background:rgba(10,12,16,0.55); border:1px solid var(--border-color); border-radius:8px;">
                <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
                    ${thumb}
                    <div style="min-width:0;">
                        <strong style="font-size:13px; color:var(--text-primary); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${it.title}</strong>
                        <span style="font-size:11px; color:var(--text-secondary);">
                            Cant: <strong>${it.qty} u.</strong> &nbsp;•&nbsp; Unit. Sug.: $ ${it.unitSug.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            ${it.weightGrams > 0 ? ` &nbsp;•&nbsp; ⚖️ ${it.weightGrams.toFixed(0)}g` : ''}
                        </span>
                    </div>
                </div>
                <div style="text-align:right; flex-shrink:0;">
                    <strong style="font-size:12.5px; color:var(--text-primary);">$ ${subTotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
            </div>
        `;
    });

    const filamentBadgeText = order.filamentDeducted
        ? '✅ Filamento descontado automáticamente del inventario'
        : '⏳ Filamento pendiente de descontar (se descuenta al marcar Terminado / Entregado)';

    const fin = getOrderFinancialBreakdown(order);

    bodyEl.innerHTML = `
        <!-- Tarjeta Financiera Principal -->
        <div style="background: linear-gradient(135deg, rgba(16,185,129,0.12), rgba(0,153,255,0.1)); border: 1px solid rgba(16,185,129,0.3); border-radius: 12px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div>
                <span style="font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 600; letter-spacing: 0.5px;">Valor Final a Cobrar</span>
                <h2 style="font-size: 24px; font-weight: 700; color: var(--success); margin: 2px 0;">$ ${finalPrice.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</h2>
                ${diffBadgeHtml}
            </div>
            <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-end;">
                <div>${buildOrderStatusSelectHtml(order.id, order.status)}</div>
                <div>${buildOrderPaymentSelectHtml(order.id, order.payment)}</div>
            </div>
        </div>

        <!-- Desglose de Caja y Ganancia Real del Pedido -->
        <div style="background: rgba(15, 23, 42, 0.75); border: 1px solid rgba(56, 189, 248, 0.25); border-radius: 10px; padding: 11px 13px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <strong style="font-size: 11.5px; color: #38bdf8; text-transform: uppercase; letter-spacing: 0.4px;">💰 Estado en Caja y Rentabilidad</strong>
                <button type="button" class="btn btn-secondary btn-small" onclick="closeViewOrderModal(); openOrderCashAdjustModal('${order.id}')" style="width: auto; padding: 3px 9px; font-size: 11px;">
                    💵 Ajustar Seña / Costo
                </button>
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px;">
                <div style="background: rgba(10,12,16,0.55); padding: 8px; border-radius: 6px; border: 1px solid var(--border-color);">
                    <span style="font-size: 10.5px; color: var(--text-secondary); display: block;">💵 Ingresado</span>
                    <strong style="font-size: 13.5px; color: #38bdf8;">$ ${fin.collectedAmount.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
                <div style="background: rgba(10,12,16,0.55); padding: 8px; border-radius: 6px; border: 1px solid var(--border-color);">
                    <span style="font-size: 10.5px; color: var(--text-secondary); display: block;">⏳ Pendiente</span>
                    <strong style="font-size: 13.5px; color: ${fin.pendingAmount > 0 ? '#fbbf24' : 'var(--text-secondary)'};">$ ${fin.pendingAmount.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
                <div style="background: rgba(10,12,16,0.55); padding: 8px; border-radius: 6px; border: 1px solid var(--border-color);">
                    <span style="font-size: 10.5px; color: var(--text-secondary); display: block;">🧱 Costo Prod.</span>
                    <strong style="font-size: 13.5px; color: #f87171;">$ ${fin.productionCost.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
                <div style="background: rgba(10,12,16,0.55); padding: 8px; border-radius: 6px; border: 1px solid rgba(16,185,129,0.3);">
                    <span style="font-size: 10.5px; color: var(--text-secondary); display: block;">📈 Ganancia Total</span>
                    <strong style="font-size: 13.5px; color: var(--success);">$ ${fin.projectedProfit.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
            </div>
        </div>

        <!-- Grilla de Valores Sugeridos y Fechas -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 10px;">
            <div style="background: rgba(10, 12, 16, 0.6); border: 1px solid var(--border-color); border-radius: 8px; padding: 10px;">
                <span style="font-size: 11px; color: var(--text-secondary); display: block;">Val. Unit. Sugerido</span>
                <strong style="font-size: 14px; color: var(--text-primary);">$ ${suggestedUnit.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
            <div style="background: rgba(10, 12, 16, 0.6); border: 1px solid var(--border-color); border-radius: 8px; padding: 10px;">
                <span style="font-size: 11px; color: var(--text-secondary); display: block;">Total Sugerido (${quantity} u.)</span>
                <strong style="font-size: 14px; color: var(--text-primary);">$ ${suggestedTotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
            <div style="background: rgba(10, 12, 16, 0.6); border: 1px solid var(--border-color); border-radius: 8px; padding: 10px;">
                <span style="font-size: 11px; color: var(--text-secondary); display: block;">📅 Fecha Pedido</span>
                <strong style="font-size: 13.5px; color: var(--text-primary);">${formattedOrderDate}</strong>
            </div>
            <div style="background: rgba(10, 12, 16, 0.6); border: 1px solid var(--border-color); border-radius: 8px; padding: 10px;">
                <span style="font-size: 11px; color: var(--text-secondary); display: block;">🚚 Fecha Entrega</span>
                <strong style="font-size: 13.5px; color: var(--text-primary);">${formattedDeliveryDate}</strong>
            </div>
        </div>

        <!-- Desglose de Productos del Pedido -->
        <div style="display:flex; flex-direction:column; gap:8px;">
            <strong style="font-size:12px; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.4px;">📦 Productos Incluidos (${quantity} unidades en total)</strong>
            ${itemsRowsHtml}
        </div>

        ${customNoteSectionHtml}

        ${extraCostSectionHtml}

        <!-- Estado de Stock de Filamento -->
        <div style="font-size: 11.5px; color: var(--text-secondary); background: rgba(10, 12, 16, 0.5); border: 1px solid var(--border-color); border-radius: 8px; padding: 9px 12px;">
            🧵 ${filamentBadgeText}
        </div>
    `;

    modal.classList.add('active');
};

window.closeViewOrderModal = function () {
    const modal = document.getElementById('modal-view-order');
    if (modal) modal.classList.remove('active');
};

window.updateOrderStatus = function (id, field, value) {
    const order = appState.orders.find(o => o.id === id);
    if (order) {
        order[field] = value;

        if (field === 'status' && (value === 'Terminado' || value === 'Entregado')) {
            deductFilamentForOrder(order);
        }

        if (field === 'payment') {
            const finalP = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
            if (value === 'Pagado Completo') {
                order.depositAmount = finalP;
            } else if (value === 'Pendiente') {
                order.depositAmount = 0;
            } else if (value === 'Seña Pagada') {
                if (!order.depositAmount || order.depositAmount <= 0 || order.depositAmount >= finalP) {
                    order.depositAmount = Number((finalP * 0.5).toFixed(2));
                }
            }
        }

        syncOrderFinancialMeta(order);
        saveStateToStorage();
        renderOrdersTable();
        if (typeof renderCashModule === 'function') renderCashModule();
        updateDashboardData();
        const viewModal = document.getElementById('modal-view-order');
        if (viewModal && viewModal.classList.contains('active')) {
            openViewOrderModal(id);
        }
        if (typeof pushOrderToCloud === 'function') pushOrderToCloud(order);

        if (field === 'payment' && value === 'Seña Pagada') {
            openOrderCashAdjustModal(id);
        }
    }
};

window.deleteOrder = function (id) {
    const order = (appState.orders || []).find(o => o.id === id);
    if (!order) return;
    if (confirm('¿Deseas mover este pedido a la sección de Eliminados? (Podrás consultarlo o restaurarlo cuando quieras)')) {
        order.deleted = true;
        order.previousStatus = order.status && order.status !== 'Eliminado' ? order.status : 'En Cola';
        order.status = 'Eliminado';
        order.deletedAt = new Date().toISOString();
        syncOrderFinancialMeta(order);

        saveStateToStorage();
        renderOrdersTable();
        if (typeof renderCashModule === 'function') renderCashModule();
        updateDashboardData();
        closeViewOrderModal();
        if (typeof pushOrderToCloud === 'function') pushOrderToCloud(order);
        showToast('🗑️ Pedido movido a Eliminados.');
    }
};

window.restoreDeletedOrder = function (id) {
    const order = (appState.orders || []).find(o => o.id === id);
    if (!order) return;
    order.deleted = false;
    order.status = normalizeActiveOrderStatus(order.previousStatus === 'Eliminado' ? 'En Cola' : (order.previousStatus || 'En Cola'));
    order.deletedAt = null;
    syncOrderFinancialMeta(order);

    saveStateToStorage();
    renderOrdersTable();
    if (typeof renderCashModule === 'function') renderCashModule();
    updateDashboardData();
    if (typeof pushOrderToCloud === 'function') pushOrderToCloud(order);
    showToast('♻️ Pedido restaurado a la lista de pedidos activos.');
};

window.permanentlyDeleteOrder = function (id) {
    if (confirm('⚠️ ¿Estás seguro de eliminar este pedido DEFINITIVAMENTE? Esta acción no se puede deshacer.')) {
        appState.orders = (appState.orders || []).filter(o => o.id !== id);
        if (appState.orderFinancialMeta && appState.orderFinancialMeta[id]) {
            delete appState.orderFinancialMeta[id];
        }
        saveStateToStorage();
        renderOrdersTable();
        if (typeof renderCashModule === 'function') renderCashModule();
        updateDashboardData();
        closeViewOrderModal();
        if (typeof deleteOrderFromCloud === 'function') deleteOrderFromCloud(id);
        showToast('Pedido eliminado definitivamente.');
    }
};

// --- MÓDULO DE CAJA, INGRESOS COBRADOS, PENDIENTES Y GANANCIA REAL ---
let currentCashOrdersFilter = 'all';

function syncOrderFinancialMeta(order) {
    if (!order || !order.id) return;
    if (!appState.orderFinancialMeta || typeof appState.orderFinancialMeta !== 'object') {
        appState.orderFinancialMeta = {};
    }
    appState.orderFinancialMeta[order.id] = {
        depositAmount: order.depositAmount,
        customProductionCost: order.customProductionCost,
        deleted: !!order.deleted,
        previousStatus: order.previousStatus || null,
        customProduct: order.customProduct || '',
        personalization: order.personalization || '',
        extraCostDesc: order.extraCostDesc || '',
        extraCostAmount: Number(order.extraCostAmount || 0),
        extraCostMode: order.extraCostMode || 'total',
        extraCostTotal: Number(order.extraCostTotal || 0),
        extraCostAddToPrice: order.extraCostAddToPrice !== false
    };
}

function getInternalProductUnitNetCost(prod) {
    if (!prod) return 0;
    if (prod.netCost !== undefined && prod.netCost !== null && Number(prod.netCost) > 0) {
        return Number(prod.netCost);
    }
    const sumParts = (Number(prod.materialCost) || 0) +
        (Number(prod.electricityCost) || 0) +
        (Number(prod.depreciationCost) || 0) +
        (Number(prod.errorMarginCost) || 0);
    if (sumParts > 0) return sumParts;
    const sug = Number(prod.suggestedPrice) || 0;
    const markup = Number(prod.markupPercent !== undefined ? prod.markupPercent : (appState.costSettings?.markupPercent || 150));
    return sug > 0 ? (sug / (1 + (markup / 100))) : 0;
}

window.calculateOrderAutoProductionCost = function (order) {
    if (!order) return 0;
    const internalList = appState.internalProducts || [];
    const defaultMarkup = Number(appState.costSettings?.markupPercent || 150);
    const finalPrice = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const quantity = Math.max(1, Number(order.quantity || 1));
    const fallbackUnitSug = Number(order.suggestedUnitPrice !== undefined ? order.suggestedUnitPrice : (finalPrice / quantity));

    let totalCost = 0;
    let matchedAnyItem = false;

    if (Array.isArray(order.items) && order.items.length > 0) {
        order.items.forEach(it => {
            if (!it || it.isExtraCost || ((it.isCustomOptional || it.isPersonalization) && !(Number(it.unitSuggestedPrice) > 0))) return;
            const qty = Math.max(1, Number(it.quantity || 1));
            const titleLower = String(it.title || '').trim().toLowerCase();
            const matchProd = internalList.find(p => p.title && p.title.trim().toLowerCase() === titleLower);
            if (matchProd) {
                totalCost += getInternalProductUnitNetCost(matchProd) * qty;
            } else {
                const unitSug = Number(it.unitSuggestedPrice !== undefined ? it.unitSuggestedPrice : fallbackUnitSug);
                totalCost += (unitSug / (1 + (defaultMarkup / 100))) * qty;
            }
            matchedAnyItem = true;
        });
    } else if (Array.isArray(order.products) && order.products.length > 0) {
        order.products.forEach(rawStr => {
            const str = String(rawStr || '').trim();
            if (!str) return;
            const m = str.match(/^(\d+)x\s+(.+)$/i);
            const qty = m ? Math.max(1, parseInt(m[1], 10)) : 1;
            const title = m ? m[2].trim() : str;
            const matchProd = internalList.find(p => p.title && p.title.trim().toLowerCase() === title.toLowerCase());
            if (matchProd) {
                totalCost += getInternalProductUnitNetCost(matchProd) * qty;
            } else {
                totalCost += (fallbackUnitSug / (1 + (defaultMarkup / 100))) * qty;
            }
            matchedAnyItem = true;
        });
    }

    if (!matchedAnyItem) {
        const sugTotal = Number(order.suggestedTotalPrice !== undefined ? order.suggestedTotalPrice : finalPrice);
        totalCost = sugTotal / (1 + (defaultMarkup / 100));
    }

    const extraInfo = typeof getOrderExtraCostInfo === 'function' ? getOrderExtraCostInfo(order) : { total: 0 };
    totalCost += (extraInfo.total || 0);

    return Number(Math.max(0, totalCost).toFixed(2));
};

window.getOrderFinancialBreakdown = function (order) {
    if (!order) {
        return {
            finalPrice: 0,
            collectedAmount: 0,
            pendingAmount: 0,
            autoProductionCost: 0,
            productionCost: 0,
            extraCostTotal: 0,
            extraCostDesc: '',
            isCustomCost: false,
            realProfitCollected: 0,
            projectedProfit: 0
        };
    }

    const finalPrice = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const payment = order.payment || 'Pendiente';

    let collectedAmount = 0;
    let pendingAmount = 0;

    if (payment === 'Pagado Completo') {
        collectedAmount = finalPrice;
        pendingAmount = 0;
    } else if (payment === 'Seña Pagada') {
        const hasValidDeposit = order.depositAmount !== undefined && order.depositAmount !== null && !isNaN(Number(order.depositAmount)) && Number(order.depositAmount) > 0;
        const rawDeposit = hasValidDeposit ? Number(order.depositAmount) : Number((finalPrice * 0.5).toFixed(2));
        collectedAmount = Math.min(finalPrice, Math.max(0, rawDeposit));
        pendingAmount = Math.max(0, Number((finalPrice - collectedAmount).toFixed(2)));
    } else {
        collectedAmount = 0;
        pendingAmount = finalPrice;
    }

    const extraInfo = typeof getOrderExtraCostInfo === 'function' ? getOrderExtraCostInfo(order) : { total: 0, desc: '' };
    const autoProductionCost = calculateOrderAutoProductionCost(order);
    const isCustomCost = order.customProductionCost !== undefined && order.customProductionCost !== null && !isNaN(Number(order.customProductionCost));
    const productionCost = isCustomCost ? Math.max(0, Number(order.customProductionCost)) : autoProductionCost;

    // Cost attributable to what has already been collected (if order has a payment/deposit, deduct its production cost; if still 0% paid, 0 collected so far)
    const realProfitCollected = collectedAmount > 0 ? Number((collectedAmount - productionCost).toFixed(2)) : 0;
    const projectedProfit = Number((finalPrice - productionCost).toFixed(2));

    return {
        finalPrice: Number(finalPrice.toFixed(2)),
        collectedAmount: Number(collectedAmount.toFixed(2)),
        pendingAmount: Number(pendingAmount.toFixed(2)),
        autoProductionCost: Number(autoProductionCost.toFixed(2)),
        productionCost: Number(productionCost.toFixed(2)),
        extraCostTotal: Number((extraInfo.total || 0).toFixed(2)),
        extraCostDesc: extraInfo.desc || '',
        isCustomCost,
        realProfitCollected,
        projectedProfit
    };
};

function isDateWithinCashPeriod(dateStr, period, fromStr, toStr) {
    if (!period || period === 'all') return true;
    if (!dateStr) return true;
    const cleanDate = String(dateStr).split('T')[0];
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    if (period === 'today') {
        return cleanDate === todayStr;
    }
    if (period === 'month') {
        const ym = todayStr.slice(0, 7);
        return cleanDate.slice(0, 7) === ym;
    }
    if (period === 'week') {
        const d = new Date(cleanDate + 'T00:00:00');
        const diffDays = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
        return diffDays >= -1 && diffDays <= 7.5;
    }
    if (period === 'custom') {
        if (fromStr && cleanDate < fromStr) return false;
        if (toStr && cleanDate > toStr) return false;
        return true;
    }
    return true;
}

window.onCashPeriodFilterChange = function () {
    const period = document.getElementById('cash-period-filter')?.value || 'all';
    const customBox = document.getElementById('cash-custom-dates-box');
    if (customBox) {
        customBox.style.display = period === 'custom' ? 'flex' : 'none';
    }
    renderCashModule();
};

window.setCashOrdersFilter = function (filterVal) {
    currentCashOrdersFilter = filterVal || 'all';
    document.querySelectorAll('[id^="cash-filter-"]').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById(`cash-filter-${currentCashOrdersFilter}`);
    if (activeBtn) activeBtn.classList.add('active');
    renderCashModule();
};

window.renderCashModule = function () {
    const ordersTbody = document.getElementById('cash-orders-table-body');
    const movTbody = document.getElementById('cash-movements-table-body');
    if (!ordersTbody) return;

    const period = document.getElementById('cash-period-filter')?.value || 'all';
    const dateFrom = document.getElementById('cash-date-from')?.value || '';
    const dateTo = document.getElementById('cash-date-to')?.value || '';
    const rawSearch = (document.getElementById('cash-orders-search')?.value || '').trim();
    const searchQuery = normalizeSearchStr(rawSearch);

    // 1. Filter active (non-deleted) orders by period
    const activeOrdersInPeriod = (appState.orders || []).filter(o => {
        if (isOrderDeleted(o)) return false;
        const rawOrderDate = o.orderDate || (o.id && !isNaN(parseInt(o.id.replace('order_', ''))) ? new Date(parseInt(o.id.replace('order_', ''))).toISOString().split('T')[0] : o.date);
        return isDateWithinCashPeriod(rawOrderDate, period, dateFrom, dateTo);
    });

    // 2. Filter manual cash movements by period
    const movementsInPeriod = (appState.cashMovements || []).filter(m => {
        return isDateWithinCashPeriod(m.date, period, dateFrom, dateTo);
    });

    // 3. Aggregate financial totals
    let totalOrdersBilled = 0;
    let totalCollectedFromPaidFull = 0;
    let totalCollectedFromDeposits = 0;
    let totalPendingFromUnpaid = 0;
    let totalPendingFromDeposits = 0;
    let totalCostOfCollectedOrders = 0;
    let totalCostAllOrders = 0;

    let countAll = activeOrdersInPeriod.length;
    let countUnpaid = 0;
    let countDeposit = 0;
    let countPaid = 0;

    activeOrdersInPeriod.forEach(o => {
        const fin = getOrderFinancialBreakdown(o);
        const pay = o.payment || 'Pendiente';

        totalOrdersBilled += fin.finalPrice;
        totalCostAllOrders += fin.productionCost;

        if (pay === 'Pagado Completo') {
            totalCollectedFromPaidFull += fin.collectedAmount;
            totalCostOfCollectedOrders += fin.productionCost;
            countPaid++;
        } else if (pay === 'Seña Pagada') {
            totalCollectedFromDeposits += fin.collectedAmount;
            totalPendingFromDeposits += fin.pendingAmount;
            totalCostOfCollectedOrders += fin.productionCost;
            countDeposit++;
            countUnpaid++;
        } else {
            totalPendingFromUnpaid += fin.pendingAmount;
            countUnpaid++;
        }
    });

    let totalExtraIncome = 0;
    let totalExtraExpenses = 0;
    movementsInPeriod.forEach(m => {
        const amt = Math.max(0, Number(m.amount) || 0);
        if (m.type === 'income') totalExtraIncome += amt;
        else totalExtraExpenses += amt;
    });

    const totalCollected = totalCollectedFromPaidFull + totalCollectedFromDeposits + totalExtraIncome;
    const totalPending = totalPendingFromUnpaid + totalPendingFromDeposits;
    const totalCostsAndExpensesForCollected = totalCostOfCollectedOrders + totalExtraExpenses;
    const totalCostsAndExpensesAll = totalCostAllOrders + totalExtraExpenses;

    // Ganancia Real (sobre lo efectivamente cobrado en caja, descontando costo de fabricación de esos pedidos y gastos extras)
    const realProfitInHand = totalCollected - totalCostsAndExpensesForCollected;
    // Ganancia Total Proyectada (cuando se cobre el 100% de lo pendiente)
    const projectedTotalProfit = (totalOrdersBilled + totalExtraIncome) - totalCostsAndExpensesAll;

    const fmtMoney = (n) => `$ ${Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    // Update KPI Cards
    const elCollected = document.getElementById('cash-kpi-collected');
    if (elCollected) elCollected.textContent = fmtMoney(totalCollected);
    const elCollectedSub = document.getElementById('cash-kpi-collected-sub');
    if (elCollectedSub) {
        const parts = [`Completos: ${fmtMoney(totalCollectedFromPaidFull)}`];
        if (totalCollectedFromDeposits > 0) parts.push(`Señas: ${fmtMoney(totalCollectedFromDeposits)}`);
        if (totalExtraIncome > 0) parts.push(`Extra: ${fmtMoney(totalExtraIncome)}`);
        elCollectedSub.textContent = parts.join(' • ');
    }

    const elPending = document.getElementById('cash-kpi-pending');
    if (elPending) elPending.textContent = fmtMoney(totalPending);
    const elPendingSub = document.getElementById('cash-kpi-pending-sub');
    if (elPendingSub) {
        elPendingSub.textContent = `${countUnpaid} pedido(s) por saldar (Sin pago: ${fmtMoney(totalPendingFromUnpaid)} • Resto señas: ${fmtMoney(totalPendingFromDeposits)})`;
    }

    const elCosts = document.getElementById('cash-kpi-costs');
    if (elCosts) elCosts.textContent = fmtMoney(totalCostsAndExpensesForCollected);
    const elCostsSub = document.getElementById('cash-kpi-costs-sub');
    if (elCostsSub) {
        elCostsSub.textContent = `Prod. cobrados: ${fmtMoney(totalCostOfCollectedOrders)} • Gastos extra: ${fmtMoney(totalExtraExpenses)} (Prod. total: ${fmtMoney(totalCostAllOrders)})`;
    }

    const elRealProfit = document.getElementById('cash-kpi-real-profit');
    if (elRealProfit) {
        elRealProfit.textContent = fmtMoney(realProfitInHand);
        elRealProfit.style.color = realProfitInHand >= 0 ? 'var(--success)' : '#f87171';
    }
    const elRealProfitSub = document.getElementById('cash-kpi-real-profit-sub');
    if (elRealProfitSub) {
        const marginPct = totalCollected > 0 ? ((realProfitInHand / totalCollected) * 100).toFixed(1) : '0.0';
        elRealProfitSub.innerHTML = `Margen s/cobrado: <strong>${marginPct}%</strong> &nbsp;•&nbsp; Al cobrar pendientes: <strong style="color:#34d399;">${fmtMoney(projectedTotalProfit)}</strong>`;
    }

    // Update filter tab counters
    const setCnt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setCnt('cash-count-all', countAll);
    setCnt('cash-count-unpaid', countUnpaid);
    setCnt('cash-count-deposit', countDeposit);
    setCnt('cash-count-paid', countPaid);

    // Render Visual Breakdown Bar
    const barContainer = document.getElementById('cash-visual-breakdown-bar');
    if (barContainer) {
        const grandTotalExpected = Math.max(1, totalOrdersBilled + totalExtraIncome);
        const pctCollected = Math.min(100, Math.max(0, (totalCollected / grandTotalExpected) * 100));
        const pctPending = Math.max(0, 100 - pctCollected);

        barContainer.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 8px;">
                <div style="font-size: 12.5px; color: var(--text-primary); font-weight: 600;">
                    📊 Total Facturado en Pedidos Activos: <strong style="color: white;">${fmtMoney(totalOrdersBilled)}</strong>
                    <span style="color: var(--text-secondary); font-weight: 400; font-size: 11.5px; margin-left: 8px;">
                        (${pctCollected.toFixed(0)}% ya ingresado a caja • ${pctPending.toFixed(0)}% pendiente de cobro)
                    </span>
                </div>
                <div style="font-size: 12px; color: var(--text-secondary); background: rgba(10,12,16,0.7); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border-color);">
                    Fórmula Ganancia Real: <strong style="color:#38bdf8;">${fmtMoney(totalCollected)}</strong> (Ingresado) − <strong style="color:#f87171;">${fmtMoney(totalCostOfCollectedOrders)}</strong> (Costo Prod.) − <strong style="color:#f87171;">${fmtMoney(totalExtraExpenses)}</strong> (Gastos) = <strong style="color:var(--success);">${fmtMoney(realProfitInHand)}</strong>
                </div>
            </div>
            <div style="width: 100%; height: 10px; background: rgba(255,255,255,0.06); border-radius: 999px; overflow: hidden; display: flex;">
                <div style="width: ${pctCollected}%; background: linear-gradient(90deg, #0ea5e9, #10b981); height: 100%; transition: width 0.3s;" title="Ingresado: ${fmtMoney(totalCollected)}"></div>
                <div style="width: ${pctPending}%; background: rgba(245, 158, 11, 0.45); height: 100%; transition: width 0.3s;" title="Pendiente: ${fmtMoney(totalPending)}"></div>
            </div>
        `;
    }

    // 4. Filter and render orders table for Caja
    const filteredForTable = activeOrdersInPeriod.filter(o => {
        const pay = o.payment || 'Pendiente';
        if (currentCashOrdersFilter === 'unpaid' && pay === 'Pagado Completo') return false;
        if (currentCashOrdersFilter === 'deposit' && pay !== 'Seña Pagada') return false;
        if (currentCashOrdersFilter === 'paid' && pay !== 'Pagado Completo') return false;

        if (searchQuery) {
            const idText = normalizeSearchStr(`#${(o.id || '').slice(-4)}`);
            const clientText = normalizeSearchStr(o.clientName || '');
            const prodsText = normalizeSearchStr(Array.isArray(o.products) ? o.products.join(' ') : (o.products || ''));
            if (!idText.includes(searchQuery) && !clientText.includes(searchQuery) && !prodsText.includes(searchQuery)) {
                return false;
            }
        }
        return true;
    });

    const sortedCashOrders = sortOrdersList(filteredForTable);
    ordersTbody.innerHTML = '';

    if (sortedCashOrders.length === 0) {
        ordersTbody.innerHTML = `
            <tr>
                <td colspan="10" style="text-align:center;color:var(--text-secondary);padding:34px;">
                    No hay pedidos que coincidan con el filtro de caja seleccionado.
                </td>
            </tr>
        `;
    } else {
        sortedCashOrders.forEach(order => {
            const fin = getOrderFinancialBreakdown(order);
            const rawOrderDate = order.orderDate || (order.id && !isNaN(parseInt(order.id.replace('order_', ''))) ? new Date(parseInt(order.id.replace('order_', ''))).toISOString().split('T')[0] : order.date);
            const formattedOrderDate = formatDateDisplay(rawOrderDate);
            const productsListText = Array.isArray(order.products) ? order.products.join(', ') : (order.products || '');
            const paymentSelectHtml = buildOrderPaymentSelectHtml(order.id, order.payment);

            const profitToDisplay = fin.collectedAmount > 0 ? fin.realProfitCollected : fin.projectedProfit;
            const profitSubLabel = fin.collectedAmount > 0 && fin.pendingAmount > 0
                ? `<span style="display:block; font-size:10px; color:var(--text-secondary);">Final: ${fmtMoney(fin.projectedProfit)}</span>`
                : (fin.collectedAmount === 0 ? `<span style="display:block; font-size:10px; color:var(--text-secondary);">Al cobrar</span>` : '');

            const quickCollectBtn = fin.pendingAmount > 0
                ? `<button type="button" class="btn btn-secondary btn-small" onclick="markOrderAsPaidFromCash('${order.id}')" style="width:auto; padding:4px 8px; font-size:11px; color:#34d399; border-color:rgba(16,185,129,0.35); background:rgba(16,185,129,0.1);" title="Dar por cobrado el 100% del pedido">✅ Cobrar</button>`
                : '';

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="white-space:nowrap;"><strong>#${order.id.slice(-4)}</strong></td>
                <td style="white-space:nowrap; font-size:12px; color:var(--text-secondary);">${formattedOrderDate}</td>
                <td style="max-width:220px;">
                    <strong style="color:var(--text-primary); font-size:13px; display:block;">${order.clientName}</strong>
                    <span style="font-size:11.5px; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:block;" title="${productsListText}">${productsListText}</span>
                </td>
                <td style="text-align:center; white-space:nowrap;">${paymentSelectHtml}</td>
                <td style="text-align:right; white-space:nowrap; font-weight:600;">${fmtMoney(fin.finalPrice)}</td>
                <td style="text-align:right; white-space:nowrap;">
                    <strong style="color:${fin.collectedAmount > 0 ? '#38bdf8' : 'var(--text-secondary)'}; font-size:13.5px;">${fmtMoney(fin.collectedAmount)}</strong>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <strong style="color:${fin.pendingAmount > 0 ? '#fbbf24' : 'var(--text-secondary)'}; font-size:13.5px;">${fmtMoney(fin.pendingAmount)}</strong>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <span style="color:#f87171; font-size:12.5px; cursor:pointer;" onclick="openOrderCashAdjustModal('${order.id}')" title="Costo de fabricación calculado desde el Catálogo Interno${fin.extraCostTotal > 0 ? ' + Costo extra (' + (fin.extraCostDesc || 'Accesorios') + ': ' + fmtMoney(fin.extraCostTotal) + ')' : ''} (clic para ajustar)">
                        ${fmtMoney(fin.productionCost)} ${fin.isCustomCost ? '⚙️' : ''}
                    </span>
                    ${fin.extraCostTotal > 0 ? `<span style="display:block; font-size:10px; color:#fbbf24;" title="${fin.extraCostDesc || 'Costo extra / accesorios'}">🧩 inc. ${fmtMoney(fin.extraCostTotal)} extra</span>` : ''}
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <strong style="color:${profitToDisplay >= 0 ? 'var(--success)' : '#f87171'}; font-size:13.5px;">${fmtMoney(profitToDisplay)}</strong>
                    ${profitSubLabel}
                </td>
                <td style="text-align:center; white-space:nowrap;">
                    <div style="display:inline-flex; gap:5px; align-items:center;">
                        ${quickCollectBtn}
                        <button type="button" class="btn btn-secondary btn-small" onclick="openOrderCashAdjustModal('${order.id}')" style="width:auto; padding:4px 7px; font-size:11px; color:#38bdf8; border-color:rgba(56,189,248,0.3);" title="Editar monto de seña o costo de producción">
                            💵 Seña/Costo
                        </button>
                        <button type="button" class="btn btn-secondary btn-small" onclick="openViewOrderModal('${order.id}')" style="width:auto; padding:4px 7px; font-size:11px;" title="Ver ficha completa">
                            👁️
                        </button>
                    </div>
                </td>
            `;
            ordersTbody.appendChild(tr);
        });
    }

    // 5. Render manual movements table
    if (movTbody) {
        movTbody.innerHTML = '';
        if (movementsInPeriod.length === 0) {
            movTbody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align:center;color:var(--text-secondary);padding:22px;">
                        No hay gastos extras o movimientos manuales registrados en este período.
                    </td>
                </tr>
            `;
        } else {
            movementsInPeriod.forEach(mov => {
                const isExp = mov.type !== 'income';
                const badgeStyle = isExp
                    ? 'background:rgba(239,68,68,0.14); color:#f87171; border:1px solid rgba(239,68,68,0.3);'
                    : 'background:rgba(16,185,129,0.14); color:#34d399; border:1px solid rgba(16,185,129,0.3);';
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="white-space:nowrap; font-size:12px; color:var(--text-secondary);">📅 ${formatDateDisplay(mov.date)}</td>
                    <td><span style="padding:3px 9px; border-radius:999px; font-size:11px; font-weight:700; ${badgeStyle}">${isExp ? '🔻 Gasto / Egreso' : '🔺 Ingreso Extra'}</span></td>
                    <td style="font-size:12.5px; color:var(--text-secondary);">${mov.category || 'General'}</td>
                    <td><strong style="font-size:13px; color:var(--text-primary);">${mov.description || ''}</strong></td>
                    <td style="text-align:right; white-space:nowrap;">
                        <strong style="font-size:13.5px; color:${isExp ? '#f87171' : 'var(--success)'};">${isExp ? '-' : '+'} ${fmtMoney(mov.amount)}</strong>
                    </td>
                    <td style="text-align:center;">
                        <button type="button" class="btn btn-secondary btn-small" onclick="deleteCashMovement('${mov.id}')" style="width:auto; padding:4px 8px; font-size:11px; color:var(--danger); border-color:rgba(239,68,68,0.25);" title="Eliminar movimiento">
                            🗑️
                        </button>
                    </td>
                `;
                movTbody.appendChild(tr);
            });
        }
    }
};

window.markOrderAsPaidFromCash = function (orderId) {
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;
    const finalP = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    order.payment = 'Pagado Completo';
    order.depositAmount = finalP;
    syncOrderFinancialMeta(order);

    saveStateToStorage();
    renderOrdersTable();
    renderCashModule();
    updateDashboardData();
    if (typeof pushOrderToCloud === 'function') pushOrderToCloud(order);
    showToast(`✅ Pedido de ${order.clientName} marcado como Pagado Completo.`);
};

window.openOrderCashAdjustModal = function (orderId) {
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;

    const modal = document.getElementById('modal-order-cash-adjust');
    if (!modal) return;

    const fin = getOrderFinancialBreakdown(order);
    const productsListText = Array.isArray(order.products) ? order.products.join(', ') : (order.products || '');

    document.getElementById('cash-adjust-order-id').value = order.id;
    document.getElementById('cash-adjust-client-label').textContent = `#${order.id.slice(-4)} — ${order.clientName}`;
    document.getElementById('cash-adjust-products-label').textContent = productsListText;
    document.getElementById('cash-adjust-total-label').textContent = `$ ${fin.finalPrice.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const statusSelect = document.getElementById('cash-adjust-payment-status');
    if (statusSelect) statusSelect.value = order.payment || 'Pendiente';

    const depositInput = document.getElementById('cash-adjust-deposit-input');
    if (depositInput) {
        const defaultDeposit = order.payment === 'Pagado Completo'
            ? fin.finalPrice
            : (order.payment === 'Seña Pagada' ? fin.collectedAmount : Number((fin.finalPrice * 0.5).toFixed(2)));
        depositInput.value = defaultDeposit.toFixed(2);
    }

    const costInput = document.getElementById('cash-adjust-cost-input');
    if (costInput) {
        costInput.value = fin.productionCost.toFixed(2);
    }

    onCashAdjustPaymentStatusChange();
    modal.classList.add('active');
};

window.closeOrderCashAdjustModal = function () {
    const modal = document.getElementById('modal-order-cash-adjust');
    if (modal) modal.classList.remove('active');
};

window.onCashAdjustPaymentStatusChange = function () {
    const orderId = document.getElementById('cash-adjust-order-id')?.value;
    const order = (appState.orders || []).find(o => o.id === orderId);
    const finalP = order ? Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0)) : 0;
    const status = document.getElementById('cash-adjust-payment-status')?.value || 'Pendiente';
    const depositInput = document.getElementById('cash-adjust-deposit-input');

    if (depositInput) {
        if (status === 'Pagado Completo') {
            depositInput.value = finalP.toFixed(2);
            depositInput.disabled = true;
        } else if (status === 'Pendiente') {
            depositInput.value = '0.00';
            depositInput.disabled = true;
        } else {
            depositInput.disabled = false;
            const cur = parseFloat(depositInput.value) || 0;
            if (cur <= 0 || cur >= finalP) {
                depositInput.value = (finalP * 0.5).toFixed(2);
            }
        }
    }
    updateCashAdjustPreview();
};

window.setCashAdjustDepositPercent = function (pct) {
    const orderId = document.getElementById('cash-adjust-order-id')?.value;
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;
    const finalP = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const statusSelect = document.getElementById('cash-adjust-payment-status');
    const depositInput = document.getElementById('cash-adjust-deposit-input');

    if (pct >= 100) {
        if (statusSelect) statusSelect.value = 'Pagado Completo';
        if (depositInput) {
            depositInput.value = finalP.toFixed(2);
            depositInput.disabled = true;
        }
    } else {
        if (statusSelect) statusSelect.value = 'Seña Pagada';
        if (depositInput) {
            depositInput.disabled = false;
            depositInput.value = ((finalP * pct) / 100).toFixed(2);
        }
    }
    updateCashAdjustPreview();
};

window.resetCashAdjustCostToAuto = function () {
    const orderId = document.getElementById('cash-adjust-order-id')?.value;
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;
    const autoCost = calculateOrderAutoProductionCost(order);
    const costInput = document.getElementById('cash-adjust-cost-input');
    if (costInput) costInput.value = autoCost.toFixed(2);
    updateCashAdjustPreview();
};

window.updateCashAdjustPreview = function () {
    const orderId = document.getElementById('cash-adjust-order-id')?.value;
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;
    const finalP = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const depositVal = Math.min(finalP, Math.max(0, parseFloat(document.getElementById('cash-adjust-deposit-input')?.value || 0) || 0));
    const costVal = Math.max(0, parseFloat(document.getElementById('cash-adjust-cost-input')?.value || 0) || 0);
    const pendingVal = Math.max(0, finalP - depositVal);
    const profitTotal = finalP - costVal;

    const pendingEl = document.getElementById('cash-adjust-pending-preview');
    if (pendingEl) {
        pendingEl.textContent = `⏳ Saldo pendiente de cobro: $ ${pendingVal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    const profitEl = document.getElementById('cash-adjust-profit-preview');
    if (profitEl) {
        profitEl.textContent = `📈 Ganancia neta del pedido: $ ${profitTotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
};

window.saveOrderCashAdjust = function () {
    const orderId = document.getElementById('cash-adjust-order-id')?.value;
    const order = (appState.orders || []).find(o => o.id === orderId);
    if (!order) return;

    const finalP = Number(order.finalPrice !== undefined ? order.finalPrice : (order.totalPrice || 0));
    const status = document.getElementById('cash-adjust-payment-status')?.value || 'Pendiente';
    const rawDeposit = Math.min(finalP, Math.max(0, parseFloat(document.getElementById('cash-adjust-deposit-input')?.value || 0) || 0));
    const rawCost = Math.max(0, parseFloat(document.getElementById('cash-adjust-cost-input')?.value || 0) || 0);
    const autoCost = calculateOrderAutoProductionCost(order);

    order.payment = status;
    if (status === 'Pagado Completo') {
        order.depositAmount = finalP;
    } else if (status === 'Pendiente') {
        order.depositAmount = 0;
    } else {
        order.depositAmount = Number(rawDeposit.toFixed(2));
    }

    if (Math.abs(rawCost - autoCost) >= 0.05) {
        order.customProductionCost = Number(rawCost.toFixed(2));
    } else {
        delete order.customProductionCost;
    }

    syncOrderFinancialMeta(order);
    saveStateToStorage();
    renderOrdersTable();
    renderCashModule();
    updateDashboardData();
    if (typeof pushOrderToCloud === 'function') pushOrderToCloud(order);
    closeOrderCashAdjustModal();
    showToast('💰 Datos de caja del pedido actualizados.');
};

window.openCashMovementModal = function () {
    const modal = document.getElementById('modal-cash-movement');
    if (!modal) return;
    document.getElementById('cash-mov-type').value = 'expense';
    document.getElementById('cash-mov-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('cash-mov-category').value = 'Insumos / Filamentos';
    document.getElementById('cash-mov-desc').value = '';
    document.getElementById('cash-mov-amount').value = '';
    modal.classList.add('active');
};

window.closeCashMovementModal = function () {
    const modal = document.getElementById('modal-cash-movement');
    if (modal) modal.classList.remove('active');
};

window.saveCashMovement = function () {
    const type = document.getElementById('cash-mov-type')?.value || 'expense';
    const date = document.getElementById('cash-mov-date')?.value || new Date().toISOString().split('T')[0];
    const category = document.getElementById('cash-mov-category')?.value || 'Otros';
    const description = (document.getElementById('cash-mov-desc')?.value || '').trim();
    const amount = parseFloat(document.getElementById('cash-mov-amount')?.value || 0) || 0;

    if (!description) {
        alert('Por favor, ingresa una descripción o concepto para el movimiento.');
        return;
    }
    if (amount <= 0) {
        alert('Por favor, ingresa un monto mayor a 0.');
        return;
    }

    if (!Array.isArray(appState.cashMovements)) appState.cashMovements = [];
    appState.cashMovements.unshift({
        id: `cmov_${Date.now()}`,
        type,
        date,
        category,
        description,
        amount: Number(amount.toFixed(2))
    });

    saveStateToStorage();
    renderCashModule();
    updateDashboardData();
    closeCashMovementModal();
    showToast(type === 'expense' ? '🔻 Gasto registrado en Caja.' : '🔺 Ingreso extra registrado en Caja.');
};

window.deleteCashMovement = function (movId) {
    if (!confirm('¿Deseas eliminar este movimiento de caja?')) return;
    appState.cashMovements = (appState.cashMovements || []).filter(m => m.id !== movId);
    saveStateToStorage();
    renderCashModule();
    updateDashboardData();
    showToast('Movimiento eliminado de Caja.');
};

// --- SOLICITUDES DE DISEÑO Y COSTO LOGIC ---
let currentDreqFilter = 'all';

window.filterDesignRequests = function (filterType) {
    currentDreqFilter = filterType || 'all';
    document.querySelectorAll('[id^="filter-dreq-"]').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById(`filter-dreq-${currentDreqFilter}`);
    if (activeBtn) activeBtn.classList.add('active');
    renderDesignRequests();
};

window.openNewDesignRequestModal = function () {
    const modal = document.getElementById('modal-design-request');
    if (!modal) return;
    document.getElementById('modal-dreq-title').textContent = 'Registrar Solicitud de Diseño y Costo';
    document.getElementById('btn-save-dreq').textContent = 'Registrar Solicitud';
    document.getElementById('dreq-edit-id').value = '';
    document.getElementById('dreq-name').value = '';
    document.getElementById('dreq-client').value = '';
    document.getElementById('dreq-description').value = '';
    document.getElementById('dreq-urls').value = '';
    document.getElementById('dreq-status').value = 'Pendiente';

    const today = new Date().toISOString().split('T')[0];
    const dateInput = document.getElementById('dreq-date');
    if (dateInput) dateInput.value = today;

    modal.classList.add('active');
};

window.openEditDesignRequestModal = function (id) {
    const req = (appState.designRequests || []).find(r => r.id === id);
    if (!req) return;

    const modal = document.getElementById('modal-design-request');
    if (!modal) return;

    document.getElementById('modal-dreq-title').textContent = 'Editar Solicitud de Diseño';
    document.getElementById('btn-save-dreq').textContent = 'Guardar Cambios';
    document.getElementById('dreq-edit-id').value = req.id;
    document.getElementById('dreq-name').value = req.title || '';
    document.getElementById('dreq-client').value = req.client || '';
    document.getElementById('dreq-description').value = req.description || '';
    document.getElementById('dreq-urls').value = Array.isArray(req.urls) ? req.urls.join('\n') : (req.urls || '');
    document.getElementById('dreq-status').value = req.status || 'Pendiente';
    document.getElementById('dreq-date').value = req.date || req.createdAt || new Date().toISOString().split('T')[0];

    modal.classList.add('active');
};

window.closeDesignRequestModal = function () {
    const modal = document.getElementById('modal-design-request');
    if (modal) modal.classList.remove('active');
};

window.saveDesignRequest = function () {
    const name = document.getElementById('dreq-name').value.trim();
    if (!name) {
        alert('Por favor, ingresa el nombre del producto o modelo 3D.');
        return;
    }

    const editId = document.getElementById('dreq-edit-id').value.trim();
    const client = document.getElementById('dreq-client').value.trim();
    const description = document.getElementById('dreq-description').value.trim();
    const status = document.getElementById('dreq-status').value;
    const date = document.getElementById('dreq-date').value || new Date().toISOString().split('T')[0];

    const rawUrls = document.getElementById('dreq-urls').value;
    const urls = rawUrls.split(/[\n,]+/).map(u => u.trim()).filter(u => u.length > 0);

    if (!appState.designRequests) appState.designRequests = [];

    if (editId) {
        const existing = appState.designRequests.find(r => r.id === editId);
        if (existing) {
            existing.title = name;
            existing.client = client;
            existing.description = description;
            existing.urls = urls;
            existing.status = status;
            existing.completed = (status === 'Realizado');
            existing.date = date;
            if (status === 'Realizado' && !existing.completedAt) {
                existing.completedAt = new Date().toISOString();
            } else if (status !== 'Realizado') {
                existing.completedAt = null;
            }
            if (typeof pushDesignRequestToCloud === 'function') pushDesignRequestToCloud(existing);
            showToast('Solicitud actualizada correctamente.');
        }
    } else {
        const newReq = {
            id: `dreq_${Date.now()}`,
            title: name,
            client,
            description,
            urls,
            status,
            completed: (status === 'Realizado'),
            date,
            createdAt: date,
            completedAt: status === 'Realizado' ? new Date().toISOString() : null
        };
        appState.designRequests.unshift(newReq);
        if (typeof pushDesignRequestToCloud === 'function') pushDesignRequestToCloud(newReq);
        showToast('Solicitud de diseño registrada.');
        if (typeof notifyNewDesignRequestWhatsApp === 'function') notifyNewDesignRequestWhatsApp(newReq);
    }

    saveStateToStorage();
    renderDesignRequests();
    closeDesignRequestModal();
};

window.toggleDesignRequestStatus = function (id) {
    const req = (appState.designRequests || []).find(r => r.id === id);
    if (!req) return;

    if (req.status === 'Realizado' || req.completed) {
        req.status = 'Pendiente';
        req.completed = false;
        req.completedAt = null;
        showToast(`"${req.title}" marcada como Pendiente.`);
    } else {
        req.status = 'Realizado';
        req.completed = true;
        req.completedAt = new Date().toISOString();
        showToast(`✅ "${req.title}" marcada como Realizada.`);
    }

    saveStateToStorage();
    renderDesignRequests();
    if (typeof pushDesignRequestToCloud === 'function') pushDesignRequestToCloud(req);
};

window.deleteDesignRequest = function (id) {
    const req = (appState.designRequests || []).find(r => r.id === id);
    if (!req) return;
    if (confirm(`¿Estás seguro de que deseas eliminar la solicitud "${req.title}"?`)) {
        appState.designRequests = appState.designRequests.filter(r => r.id !== id);
        saveStateToStorage();
        renderDesignRequests();
        if (typeof deleteDesignRequestFromCloud === 'function') deleteDesignRequestFromCloud(id);
        showToast('Solicitud eliminada.');
    }
};

window.startCostingDesignRequest = function (id) {
    const req = (appState.designRequests || []).find(r => r.id === id);
    if (!req) return;
    switchModule('calculator');
    const nameInput = document.getElementById('calc-prod-name');
    if (nameInput) {
        nameInput.value = req.title;
        nameInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        nameInput.focus();
    }
    showToast(`Cargando "${req.title}" en la Calculadora de Costos...`);
};

window.renderDesignRequests = function () {
    const tbody = document.getElementById('design-requests-table-body');
    if (!tbody) return;

    const list = appState.designRequests || [];
    const totalCount = list.length;
    const pendingCount = list.filter(r => r.status !== 'Realizado' && !r.completed).length;
    const doneCount = list.filter(r => r.status === 'Realizado' || r.completed).length;

    // Update KPI counters
    const kpiTotal = document.getElementById('kpi-dreq-total');
    if (kpiTotal) kpiTotal.textContent = totalCount;
    const kpiPending = document.getElementById('kpi-dreq-pending');
    if (kpiPending) kpiPending.textContent = pendingCount;
    const kpiDone = document.getElementById('kpi-dreq-done');
    if (kpiDone) kpiDone.textContent = doneCount;

    // Update tab counts
    const countAll = document.getElementById('count-dreq-all');
    if (countAll) countAll.textContent = totalCount;
    const countPending = document.getElementById('count-dreq-pending');
    if (countPending) countPending.textContent = pendingCount;
    const countDone = document.getElementById('count-dreq-done');
    if (countDone) countDone.textContent = doneCount;

    const query = (document.getElementById('dreq-search')?.value || '').toLowerCase().trim();

    let filtered = list;
    if (currentDreqFilter === 'pending') {
        filtered = filtered.filter(r => r.status !== 'Realizado' && !r.completed);
    } else if (currentDreqFilter === 'done') {
        filtered = filtered.filter(r => r.status === 'Realizado' || r.completed);
    }

    if (query) {
        filtered = filtered.filter(r => {
            const titleMatch = (r.title || '').toLowerCase().includes(query);
            const clientMatch = (r.client || '').toLowerCase().includes(query);
            const descMatch = (r.description || '').toLowerCase().includes(query);
            const urlsMatch = Array.isArray(r.urls) && r.urls.some(u => u.toLowerCase().includes(query));
            return titleMatch || clientMatch || descMatch || urlsMatch;
        });
    }

    tbody.innerHTML = '';
    if (filtered.length === 0) {
        let msg = 'No hay solicitudes registradas. Haz clic en "Nueva Solicitud" para comenzar.';
        if (query) msg = `No se encontraron solicitudes que coincidan con "${query}".`;
        else if (currentDreqFilter === 'pending') msg = '¡Excelente! No tienes solicitudes pendientes.';
        else if (currentDreqFilter === 'done') msg = 'Aún no hay solicitudes marcadas como realizadas.';

        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center;color:var(--text-secondary);padding:36px;">${msg}</td>
            </tr>
        `;
        return;
    }

    filtered.forEach(req => {
        const tr = document.createElement('tr');
        const isDone = (req.status === 'Realizado' || req.completed);
        if (isDone) tr.classList.add('dreq-completed-row');

        // Format Date
        let dateFormatted = 'Sin fecha';
        const rawDate = req.date || req.createdAt;
        if (rawDate) {
            const parts = rawDate.split('-');
            if (parts.length === 3) dateFormatted = `${parts[2]}/${parts[1]}/${parts[0]}`;
            else dateFormatted = rawDate;
        }

        // Format URLs
        const urls = Array.isArray(req.urls) ? req.urls : (req.urls ? [req.urls] : []);
        let urlsHtml = '<span style="color:var(--text-secondary); font-size:12px;">Sin enlaces</span>';
        if (urls.length > 0) {
            urlsHtml = '<div style="display:flex; flex-wrap:wrap; gap:6px;">';
            urls.forEach((u, i) => {
                let domain = 'STL';
                try {
                    const h = new URL(u.startsWith('http') ? u : 'https://' + u).hostname.replace('www.', '');
                    if (h.includes('thingiverse')) domain = 'Thingiverse';
                    else if (h.includes('printables')) domain = 'Printables';
                    else if (h.includes('makerworld')) domain = 'MakerWorld';
                    else if (h.includes('cults3d')) domain = 'Cults3D';
                    else if (h.includes('drive.google')) domain = 'Drive';
                    else if (h.includes('thangs')) domain = 'Thangs';
                    else domain = h.length > 14 ? h.substring(0, 12) + '...' : h;
                } catch (e) {
                    domain = `STL #${i + 1}`;
                }
                const fullUrl = u.startsWith('http') ? u : 'https://' + u;
                urlsHtml += `
                    <a href="${fullUrl}" target="_blank" rel="noopener noreferrer" class="stl-link-badge" title="${fullUrl}">
                        🌐 ${domain} ↗
                    </a>
                `;
            });
            urlsHtml += '</div>';
        }

        // Status toggle button
        const statusBtnHtml = isDone
            ? `<button class="btn-status-toggle done" onclick="toggleDesignRequestStatus('${req.id}')" title="Clic para marcar como Pendiente">✅ Realizado</button>`
            : `<button class="btn-status-toggle pending" onclick="toggleDesignRequestStatus('${req.id}')" title="Clic para marcar como Realizado">⏳ Pendiente</button>`;

        tr.innerHTML = `
            <td style="text-align:center;">${statusBtnHtml}</td>
            <td style="white-space:nowrap; font-size:12px; color:var(--text-secondary);">📅 ${dateFormatted}</td>
            <td>
                <strong style="color:var(--text-primary); font-size:13.5px; ${isDone ? 'text-decoration:line-through; opacity:0.75;' : ''}">${req.title}</strong>
                ${req.client ? `<div style="font-size:11px; color:var(--text-secondary); margin-top:2px;">👤 ${req.client}</div>` : ''}
            </td>
            <td style="font-size:12.5px; color:var(--text-primary); max-width:260px; line-height:1.4;">
                ${req.description ? req.description.replace(/\n/g, '<br>') : '<span style="color:var(--text-secondary); font-style:italic;">Sin observaciones</span>'}
            </td>
            <td>${urlsHtml}</td>
            <td style="text-align: center;">
                <div style="display:inline-flex; gap:6px; align-items:center;">
                    <button class="btn btn-secondary btn-small" onclick="startCostingDesignRequest('${req.id}')" style="background:rgba(99,102,241,0.1); border-color:rgba(99,102,241,0.3); color:#818cf8; width:auto;" title="Calcular costo en la Calculadora">
                        🧮 Costear
                    </button>
                    <button class="btn btn-secondary btn-small" onclick="openEditDesignRequestModal('${req.id}')" style="width:auto; padding:5px 8px;" title="Editar solicitud">
                        ✏️
                    </button>
                    <button class="btn btn-secondary btn-small" onclick="deleteDesignRequest('${req.id}')" style="background:transparent; color:var(--danger); border-color:rgba(239,68,68,0.25); width:auto; padding:5px 8px;" title="Eliminar solicitud">
                        🗑️
                    </button>
                </div>
            </td>
        `;

        tbody.appendChild(tr);
    });
};

function getPrintBadgeClass(status) {
    switch (status) {
        case 'En Cola': return 'badge-print-pending';
        case 'Laminando': return 'badge-print-slicing';
        case 'Imprimiendo': return 'badge-print-printing';
        case 'Terminado': return 'badge-print-finished';
        case 'Entregado': return 'badge-print-delivered';
        default: return 'badge-print-pending';
    }
}

function getPaymentBadgeClass(payment) {
    switch (payment) {
        case 'Pendiente': return 'badge-pay-pending';
        case 'Seña Pagada': return 'badge-pay-deposit';
        case 'Pagado Completo': return 'badge-pay-paid';
        default: return 'badge-pay-pending';
    }
}

function parsePriceStringToFloat(priceStr) {
    if (!priceStr) return 0;
    let cleanStr = priceStr.replace(/[^0-9,\.]/g, '').trim();
    if (cleanStr.includes(',') && cleanStr.includes('.')) {
        if (cleanStr.indexOf(',') > cleanStr.indexOf('.')) {
            cleanStr = cleanStr.replace(/,/g, '');
        } else {
            cleanStr = cleanStr.replace(/\./g, '').replace(/,/g, '.');
        }
    } else if (cleanStr.includes(',')) {
        const parts = cleanStr.split(',');
        if (parts.length === 2 && parts[1].length === 2) {
            cleanStr = cleanStr.replace(/,/g, '.');
        } else {
            cleanStr = cleanStr.replace(/,/g, '');
        }
    } else if (cleanStr.includes('.')) {
        const parts = cleanStr.split('.');
        if (parts.length === 2 && parts[1].length === 2) {
            // Decimal dot, keep
        } else {
            cleanStr = cleanStr.replace(/\./g, '');
        }
    }
    const num = parseFloat(cleanStr);
    return isNaN(num) ? 0 : num;
}

function deductFilamentForOrder(order) {
    if (order.filamentDeducted) return;

    let totalGramsToDeduct = 0;

    if (order.items && Array.isArray(order.items) && order.items.length > 0) {
        order.items.forEach(it => {
            if (!it || it.isExtraCost || it.isPersonalization || it.isCustomOptional) return;
            const internalProd = (appState.internalProducts || []).find(p => p.title === it.title);
            const qty = it.quantity || 1;
            if (internalProd && internalProd.weightGrams) {
                totalGramsToDeduct += (parseFloat(internalProd.weightGrams) || 0) * qty;
            } else if (it.weightGrams) {
                totalGramsToDeduct += (parseFloat(it.weightGrams) || 0) * qty;
            } else {
                totalGramsToDeduct += 50 * qty;
            }
        });
    } else if (order.products && Array.isArray(order.products)) {
        order.products.forEach(prodTitle => {
            const cleanTitle = prodTitle.replace(/^\d+x\s*/, '');
            const internalProd = (appState.internalProducts || []).find(p => p.title === cleanTitle);
            if (internalProd && internalProd.weightGrams) {
                totalGramsToDeduct += parseFloat(internalProd.weightGrams) || 0;
            } else {
                const prod = (appState.products || []).find(p => p.title === cleanTitle);
                if (prod) {
                    const match = prod.description ? prod.description.match(/(\d+(?:\.\d+)?)\s*g(?:grams|ramos)?/i) : null;
                    if (match) {
                        totalGramsToDeduct += parseFloat(match[1]);
                    } else {
                        totalGramsToDeduct += 50;
                    }
                } else {
                    totalGramsToDeduct += 50;
                }
            }
        });
    }

    if (totalGramsToDeduct > 0 && appState.inventory && appState.inventory.length > 0) {
        const spool = appState.inventory[0];
        if (spool) {
            spool.remainingGrams = Math.max(0, spool.remainingGrams - totalGramsToDeduct);
            order.filamentDeducted = true;
            console.log(`Auto-deducted ${totalGramsToDeduct}g from spool ${spool.brand} ${spool.color}. Remaining: ${spool.remainingGrams}g`);
            renderInventoryGrid();
        }
    }
}

// --- DASHBOARD SYNC LOGIC (CENTRO DE COMANDO DEL TALLER) ---
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.openOrdersWithSummaryExpanded = function () {
    isPendingSummaryCollapsed = false;
    activePendingGroupFilter = null;
    switchModule('orders');
};

window.openDashboardModelFilter = function (groupKey, groupLabel, orderIdsArr) {
    currentPendingSummaryGroupMode = 'smart';
    try { localStorage.setItem('jf3d_pending_summary_mode', 'smart'); } catch (e) { }
    currentPendingSummaryScope = 'all';
    try { localStorage.setItem('jf3d_pending_summary_scope', 'all'); } catch (e) { }
    isPendingSummaryCollapsed = false;
    activePendingGroupFilter = {
        key: groupKey,
        label: groupLabel,
        orderIds: new Set(Array.isArray(orderIdsArr) ? orderIdsArr : [])
    };
    if (currentOrderStatusFilter === 'Entregado' || currentOrderStatusFilter === 'Eliminado') {
        currentOrderStatusFilter = 'all';
        document.querySelectorAll('[id^="filter-order-status-"]').forEach(btn => btn.classList.remove('active'));
        const activeBtn = document.getElementById('filter-order-status-all');
        if (activeBtn) activeBtn.classList.add('active');
    }
    switchModule('orders');
};

window.openDashboardUrgentOrders = function () {
    currentOrderStatusFilter = 'all';
    activePendingGroupFilter = null;
    document.querySelectorAll('[id^="filter-order-status-"]').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById('filter-order-status-all');
    if (activeBtn) activeBtn.classList.add('active');
    const sortSel = document.getElementById('orders-sort-select');
    if (sortSel) sortSel.value = 'deliveryDate_asc';
    if (typeof onOrdersSortSelectChange === 'function') {
        onOrdersSortSelectChange('deliveryDate_asc');
    } else {
        currentOrdersSort = 'deliveryDate_asc';
    }
    switchModule('orders');
};

window.openDashboardUnpaidOrders = function () {
    switchModule('cash');
    if (typeof setCashOrdersFilter === 'function') {
        setCashOrdersFilter('unpaid');
    }
};

function formatDashDateDMY(raw) {
    if (!raw) return 'Sin fecha';
    const clean = String(raw).split('T')[0];
    const p = clean.split('-');
    if (p.length === 3) return `${p[2]}/${p[1]}/${p[0].slice(-2)}`;
    return clean;
}

function getDeliveryUrgencyInfo(rawDateStr) {
    if (!rawDateStr) {
        return { cls: '', badgeText: '📅 Sin fecha', badgeStyle: 'background:rgba(148,163,184,0.14);color:#94a3b8;border:1px solid rgba(148,163,184,0.28);', isUrgent: false, diffDays: 9999 };
    }
    const clean = String(rawDateStr).split('T')[0];
    const parts = clean.split('-');
    if (parts.length !== 3) {
        return { cls: '', badgeText: `📅 ${clean}`, badgeStyle: 'background:rgba(148,163,184,0.14);color:#94a3b8;border:1px solid rgba(148,163,184,0.28);', isUrgent: false, diffDays: 9999 };
    }
    const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    const dmy = `${parts[2]}/${parts[1]}`;

    if (diffDays < 0) {
        const late = Math.abs(diffDays);
        return {
            cls: 'urgency-overdue',
            badgeText: `🔴 Vencido (${late}d) • ${dmy}`,
            badgeStyle: 'background:rgba(239,68,68,0.18);color:#fca5a5;border:1px solid rgba(239,68,68,0.45);',
            isUrgent: true,
            diffDays
        };
    }
    if (diffDays === 0) {
        return {
            cls: 'urgency-today',
            badgeText: `🟠 Entrega HOY • ${dmy}`,
            badgeStyle: 'background:rgba(249,115,22,0.18);color:#fdba74;border:1px solid rgba(249,115,22,0.45);',
            isUrgent: true,
            diffDays
        };
    }
    if (diffDays === 1) {
        return {
            cls: 'urgency-soon',
            badgeText: `🟡 Mañana • ${dmy}`,
            badgeStyle: 'background:rgba(245,158,11,0.16);color:#fcd34d;border:1px solid rgba(245,158,11,0.4);',
            isUrgent: false,
            diffDays
        };
    }
    if (diffDays <= 4) {
        return {
            cls: 'urgency-soon',
            badgeText: `⏳ En ${diffDays} días • ${dmy}`,
            badgeStyle: 'background:rgba(245,158,11,0.12);color:#fde68a;border:1px solid rgba(245,158,11,0.3);',
            isUrgent: false,
            diffDays
        };
    }
    return {
        cls: '',
        badgeText: `🚚 ${dmy}/${parts[0].slice(-2)}`,
        badgeStyle: 'background:rgba(56,189,248,0.12);color:#7dd3fc;border:1px solid rgba(56,189,248,0.3);',
        isUrgent: false,
        diffDays
    };
}

window.updateDashboardData = function () {
    const now = new Date();
    const hour = now.getHours();

    // 1. Saludo dinámico según la hora
    const greetEl = document.getElementById('dashboard-greeting');
    if (greetEl) {
        if (hour >= 5 && hour < 12) greetEl.textContent = '¡Buenos días!';
        else if (hour >= 12 && hour < 20) greetEl.textContent = '¡Buenas tardes!';
        else greetEl.textContent = '¡Buenas noches!';
    }

    // 2. Fecha formateada limpia
    const dateHeader = document.getElementById('dashboard-date');
    if (dateHeader) {
        const options = { weekday: 'long', day: 'numeric', month: 'long' };
        const rawStr = now.toLocaleDateString('es-AR', options);
        dateHeader.textContent = `JF 3D Studio • ${rawStr.charAt(0).toUpperCase() + rawStr.slice(1)}`;
    }

    // 3. Una sola frase discreta de estado (sin números de dinero)
    const statusLine = document.getElementById('dashboard-status-line');
    if (statusLine) {
        const activeOrders = (appState.orders || []).filter(o => !isOrderDeleted(o));
        const pendingOrders = activeOrders.filter(o => {
            const st = normalizeActiveOrderStatus(o.status);
            return st === 'En Cola' || st === 'Terminado';
        });

        if (pendingOrders.length === 0) {
            statusLine.textContent = '✨ Todo al día — sin pedidos pendientes';
        } else {
            const label = pendingOrders.length === 1 ? 'pedido activo' : 'pedidos activos';
            statusLine.textContent = `📦 Tenés ${pendingOrders.length} ${label}`;
        }
    }
};

// --- MÓDULO 6: CONTROL DE IMPRESORAS 3D (FLOTA, CUOTAS Y MANTENIMIENTO) ---
let currentPrintersFilter = 'all';

function getDefaultStudioPrinters() {
    return [
        {
            id: 'printer_kobra3_1',
            brand: 'Anycubic',
            model: 'Kobra 3',
            status: 'Disponible',
            nozzle: '0.4 mm',
            buildVolume: '250×250×260 mm • Multicolor',
            arrivalLabel: 'En taller',
            hoursUsed: 0,
            maintIntervalHours: 250,
            lastMaintHours: 0,
            paymentType: 'paid',
            totalCost: 0,
            installmentsTotal: 1,
            installmentsPaid: 1,
            installmentAmount: 0,
            notes: 'Equipo principal en producción.',
            maintenanceLogs: []
        },
        {
            id: 'printer_kobra3_v2',
            brand: 'Anycubic',
            model: 'Kobra 3 V2',
            status: 'Disponible',
            nozzle: '0.4 mm',
            buildVolume: '250×250×260 mm • Multicolor',
            arrivalLabel: 'En taller',
            hoursUsed: 0,
            maintIntervalHours: 250,
            lastMaintHours: 0,
            paymentType: 'paid',
            totalCost: 0,
            installmentsTotal: 1,
            installmentsPaid: 1,
            installmentAmount: 0,
            notes: 'Segunda unidad operativa en taller.',
            maintenanceLogs: []
        },
        {
            id: 'printer_snapmaker_u1',
            brand: 'Snapmaker',
            model: 'U1',
            status: 'Disponible',
            nozzle: '0.4 mm',
            buildVolume: 'Multicabezal / Alta velocidad',
            arrivalLabel: 'En taller',
            hoursUsed: 0,
            maintIntervalHours: 250,
            lastMaintHours: 0,
            paymentType: 'installments',
            totalCost: 0,
            installmentsTotal: 12,
            installmentsPaid: 1,
            installmentAmount: 0,
            notes: 'Financiada en 12 cuotas (1 cuota paga). Editá para cargar el valor mensual de la cuota.',
            maintenanceLogs: []
        },
        {
            id: 'printer_kobra_x_1',
            brand: 'Anycubic',
            model: 'Kobra X #1',
            status: 'En Camino',
            nozzle: '0.4 mm',
            buildVolume: 'Nueva generación • Multicolor',
            arrivalLabel: 'Llega en Enero',
            hoursUsed: 0,
            maintIntervalHours: 250,
            lastMaintHours: 0,
            paymentType: 'installments',
            totalCost: 0,
            installmentsTotal: 12,
            installmentsPaid: 1,
            installmentAmount: 0,
            notes: 'Llega en Enero. Financiada en 12 cuotas (1 cuota paga).',
            maintenanceLogs: []
        },
        {
            id: 'printer_kobra_x_2',
            brand: 'Anycubic',
            model: 'Kobra X #2',
            status: 'En Camino',
            nozzle: '0.4 mm',
            buildVolume: 'Nueva generación • Multicolor',
            arrivalLabel: 'Llega en Enero',
            hoursUsed: 0,
            maintIntervalHours: 250,
            lastMaintHours: 0,
            paymentType: 'installments',
            totalCost: 0,
            installmentsTotal: 12,
            installmentsPaid: 1,
            installmentAmount: 0,
            notes: 'Llega en Enero. Financiada en 12 cuotas (1 cuota paga).',
            maintenanceLogs: []
        }
    ];
}

function ensureDefaultPrintersLoaded() {
    if (!Array.isArray(appState.printers) || appState.printers.length === 0) {
        appState.printers = getDefaultStudioPrinters();
        saveStateToStorage();
    }
    return appState.printers;
}

function getPrinterFinanceSummary(p) {
    if (!p) return { isInstallments: false, isFullyPaid: true, totalInst: 1, paidInst: 1, remainingInst: 0, instAmount: 0, totalAmount: 0, paidAmount: 0, remainingAmount: 0, pct: 100 };
    const isInst = p.paymentType === 'installments';
    if (!isInst) {
        const total = Math.max(0, Number(p.totalCost || 0));
        return {
            isInstallments: false,
            isFullyPaid: true,
            totalInst: 1,
            paidInst: 1,
            remainingInst: 0,
            instAmount: 0,
            totalAmount: total,
            paidAmount: total,
            remainingAmount: 0,
            pct: 100
        };
    }

    const totalInst = Math.max(1, parseInt(p.installmentsTotal || 12, 10) || 12);
    const paidInst = Math.min(totalInst, Math.max(0, parseInt(p.installmentsPaid ?? 0, 10) || 0));
    const remainingInst = Math.max(0, totalInst - paidInst);
    const instAmount = Math.max(0, Number(p.installmentAmount || 0));
    const totalAmount = instAmount > 0 ? (instAmount * totalInst) : Math.max(0, Number(p.totalCost || 0));
    const paidAmount = instAmount > 0 ? (instAmount * paidInst) : (totalInst > 0 ? (totalAmount * (paidInst / totalInst)) : 0);
    const remainingAmount = Math.max(0, totalAmount - paidAmount);
    const pct = Math.min(100, Math.round((paidInst / totalInst) * 100));

    return {
        isInstallments: true,
        isFullyPaid: remainingInst === 0,
        totalInst,
        paidInst,
        remainingInst,
        instAmount: Number(instAmount.toFixed(2)),
        totalAmount: Number(totalAmount.toFixed(2)),
        paidAmount: Number(paidAmount.toFixed(2)),
        remainingAmount: Number(remainingAmount.toFixed(2)),
        pct
    };
}

function getPrinterStatusPillStyle(status) {
    switch (status) {
        case 'Imprimiendo':
            return 'background: rgba(249, 115, 22, 0.16); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.4);';
        case 'En Camino':
            return 'background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);';
        case 'Mantenimiento':
            return 'background: rgba(245, 158, 11, 0.16); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4);';
        case 'Pausada':
            return 'background: rgba(148, 163, 184, 0.16); color: #94a3b8; border: 1px solid rgba(148, 163, 184, 0.35);';
        case 'Disponible':
        default:
            return 'background: rgba(16, 185, 129, 0.16); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4);';
    }
}

window.setPrintersFilter = function (filterVal) {
    currentPrintersFilter = filterVal || 'all';
    document.querySelectorAll('[id^="filter-printer-"]').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById(`filter-printer-${currentPrintersFilter}`);
    if (activeBtn) activeBtn.classList.add('active');
    renderPrintersModule();
};

window.renderPrintersModule = function () {
    const grid = document.getElementById('printers-grid');
    const instTbody = document.getElementById('printers-installments-tbody');
    if (!grid) return;

    const printers = ensureDefaultPrintersLoaded();
    const fmtMoney = (n) => `$ ${Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    // 1. KPIs & Counters
    let activeCount = 0;
    let incomingCount = 0;
    let installmentsActiveCount = 0;
    let fullyPaidCount = 0;
    let monthlyCommitment = 0;
    let totalRemainingDebt = 0;
    let totalPaidSoFar = 0;
    let totalHours = 0;
    let maintAlertsCount = 0;

    printers.forEach(p => {
        const fin = getPrinterFinanceSummary(p);
        if (p.status === 'En Camino') incomingCount++;
        else activeCount++;

        if (fin.isInstallments && !fin.isFullyPaid) {
            installmentsActiveCount++;
            monthlyCommitment += fin.instAmount;
        } else {
            fullyPaidCount++;
        }

        totalRemainingDebt += fin.remainingAmount;
        totalPaidSoFar += fin.paidAmount;

        const hrs = Math.max(0, Number(p.hoursUsed || 0));
        totalHours += hrs;
        const interval = Math.max(20, Number(p.maintIntervalHours || 250));
        const sinceLast = hrs - Math.max(0, Number(p.lastMaintHours || 0));
        if (p.status !== 'En Camino' && sinceLast >= interval) {
            maintAlertsCount++;
        }
    });

    const setEl = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    setEl('printers-kpi-total', `${printers.length} equipos`);
    setEl('printers-kpi-total-sub', `🟢 ${activeCount} en taller • 📦 ${incomingCount} en camino`);

    setEl('printers-kpi-monthly', fmtMoney(monthlyCommitment));
    setEl('printers-kpi-monthly-sub', installmentsActiveCount > 0
        ? `${installmentsActiveCount} equipo(s) con cuotas activas`
        : 'Sin cuotas pendientes este mes');

    setEl('printers-kpi-remaining', fmtMoney(totalRemainingDebt));
    setEl('printers-kpi-remaining-sub', `Ya abonado en equipos: ${fmtMoney(totalPaidSoFar)}`);

    setEl('printers-kpi-hours', `${totalHours.toLocaleString('es-AR')} hs`);
    setEl('printers-kpi-hours-sub', maintAlertsCount > 0
        ? `⚠️ ${maintAlertsCount} equipo(s) requieren mantenimiento`
        : '✅ Todos los equipos al día');

    setEl('count-printers-all', printers.length);
    setEl('count-printers-active', activeCount);
    setEl('count-printers-incoming', incomingCount);
    setEl('count-printers-installments', installmentsActiveCount);
    setEl('count-printers-paid', fullyPaidCount);

    // 2. Filter printers
    const filtered = printers.filter(p => {
        const fin = getPrinterFinanceSummary(p);
        if (currentPrintersFilter === 'active') return p.status !== 'En Camino';
        if (currentPrintersFilter === 'incoming') return p.status === 'En Camino';
        if (currentPrintersFilter === 'installments') return fin.isInstallments && !fin.isFullyPaid;
        if (currentPrintersFilter === 'paid') return fin.isFullyPaid;
        return true;
    });

    // 3. Render visual printer cards
    grid.innerHTML = '';
    if (filtered.length === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align:center; color:var(--text-secondary); padding:34px; border:1px dashed var(--border-color); border-radius:10px;">
                No hay impresoras en el filtro seleccionado.
            </div>
        `;
    } else {
        const statusOptions = [
            { val: 'Disponible', label: '🟢 Disponible' },
            { val: 'Imprimiendo', label: '🔥 Imprimiendo' },
            { val: 'En Camino', label: '📦 En Camino' },
            { val: 'Mantenimiento', label: '🔧 Mantenimiento' },
            { val: 'Pausada', label: '⏸️ Pausada' }
        ];

        filtered.forEach(p => {
            const fin = getPrinterFinanceSummary(p);
            const hrs = Math.max(0, Number(p.hoursUsed || 0));
            const interval = Math.max(20, Number(p.maintIntervalHours || 250));
            const lastMaint = Math.max(0, Number(p.lastMaintHours || 0));
            const hoursSinceMaint = Math.max(0, hrs - lastMaint);
            const maintDue = p.status !== 'En Camino' && hoursSinceMaint >= interval;
            const maintLogsCount = Array.isArray(p.maintenanceLogs) ? p.maintenanceLogs.length : 0;

            let statusSelectHtml = `<select class="pill-select" onchange="updatePrinterStatus('${p.id}', this.value)" style="padding: 4px 9px; font-size: 11.5px; font-weight: 700; width: auto; border-radius: 999px; cursor: pointer; outline: none; ${getPrinterStatusPillStyle(p.status)}">`;
            statusOptions.forEach(opt => {
                statusSelectHtml += `<option value="${opt.val}" ${p.status === opt.val ? 'selected' : ''} style="background:#0f172a; color:white;">${opt.label}</option>`;
            });
            statusSelectHtml += `</select>`;

            let financeBlockHtml = '';
            if (fin.isFullyPaid && !fin.isInstallments) {
                financeBlockHtml = `
                    <div style="background: rgba(16, 185, 129, 0.09); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 8px; padding: 9px 11px; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                        <div>
                            <strong style="font-size: 12px; color: #34d399; display: block;">✅ Pagada 100%</strong>
                            <span style="font-size: 11px; color: var(--text-secondary);">Sin deuda ni cuotas pendientes</span>
                        </div>
                        ${fin.totalAmount > 0 ? `<strong style="font-size: 13px; color: var(--text-primary);">${fmtMoney(fin.totalAmount)}</strong>` : ''}
                    </div>
                `;
            } else {
                const barColor = fin.isFullyPaid ? '#10b981' : 'linear-gradient(90deg, #a855f7, #38bdf8)';
                const missingPriceHint = fin.instAmount <= 0
                    ? `<span style="color:#fbbf24; font-size:11px; cursor:pointer; text-decoration:underline;" onclick="openPrinterModal('${p.id}')">⚠️ Cargar valor de cuota</span>`
                    : `<strong style="color:#c084fc; font-size:12.5px;">${fmtMoney(fin.instAmount)} / mes</strong>`;

                financeBlockHtml = `
                    <div style="background: rgba(168, 85, 247, 0.08); border: 1px solid rgba(168, 85, 247, 0.32); border-radius: 8px; padding: 10px 11px; display: flex; flex-direction: column; gap: 7px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                            <strong style="font-size: 12px; color: ${fin.isFullyPaid ? '#34d399' : '#e9d5ff'};">
                                ${fin.isFullyPaid ? '✅ Plan Completado' : `💳 Cuota ${fin.paidInst} de ${fin.totalInst}`}
                            </strong>
                            ${missingPriceHint}
                        </div>
                        <div style="width: 100%; height: 7px; background: rgba(255,255,255,0.08); border-radius: 999px; overflow: hidden;">
                            <div style="width: ${fin.pct}%; height: 100%; background: ${barColor}; border-radius: 999px; transition: width 0.3s;"></div>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: var(--text-secondary); flex-wrap: wrap; gap: 6px;">
                            <span>Faltan: <strong style="color:${fin.remainingInst > 0 ? '#fbbf24' : '#34d399'};">${fin.remainingInst} cuota(s)</strong> (${fin.pct}%)</span>
                            ${fin.remainingAmount > 0 ? `<span>Resta: <strong style="color:#fbbf24;">${fmtMoney(fin.remainingAmount)}</strong></span>` : ''}
                        </div>
                    </div>
                `;
            }

            const borderColor = p.status === 'En Camino'
                ? 'rgba(56, 189, 248, 0.4)'
                : (maintDue ? 'rgba(245, 158, 11, 0.55)' : 'var(--border-color)');

            const card = document.createElement('div');
            card.style.cssText = `background: rgba(15, 18, 25, 0.82); border: 1px solid ${borderColor}; border-radius: 12px; padding: 15px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px;`;
            card.innerHTML = `
                <!-- Header -->
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;">
                    <div style="min-width: 0;">
                        <span style="font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.6px; color: #38bdf8; font-weight: 700;">${p.brand || 'Impresora 3D'}</span>
                        <h3 style="margin: 2px 0 3px 0; font-size: 16.5px; color: white;">${p.model || 'Sin nombre'}</h3>
                        <div style="font-size: 11.5px; color: var(--text-secondary); display: flex; flex-wrap: wrap; gap: 8px;">
                            ${p.nozzle ? `<span>🔩 ${p.nozzle}</span>` : ''}
                            ${p.buildVolume ? `<span>📐 ${p.buildVolume}</span>` : ''}
                            ${p.arrivalLabel ? `<span>📅 ${p.arrivalLabel}</span>` : ''}
                        </div>
                    </div>
                    <div style="flex-shrink: 0;">
                        ${statusSelectHtml}
                    </div>
                </div>

                <!-- Pago / Cuotas -->
                ${financeBlockHtml}

                <!-- Horas de Uso y Mantenimiento -->
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; background: rgba(10,12,16,0.6); border: 1px solid ${maintDue ? 'rgba(245,158,11,0.45)' : 'var(--border-color)'}; border-radius: 8px; padding: 8px 10px; font-size: 11.5px;">
                    <div>
                        <span style="color: var(--text-secondary);">⏱️ Uso:</span>
                        <strong style="color: white; margin-left: 3px;">${hrs} hs</strong>
                        <span style="color: ${maintDue ? '#fbbf24' : 'var(--text-secondary)'}; margin-left: 8px;">
                            ${maintDue ? `⚠️ Mant. recomendado (${hoursSinceMaint}/${interval}h)` : `🔧 Mant: ${hoursSinceMaint}/${interval}h`}
                        </span>
                    </div>
                    <button type="button" class="btn btn-secondary btn-small" onclick="quickAddPrinterHours('${p.id}')"
                        style="width: auto; padding: 3px 8px; font-size: 11px;" title="Sumar horas de impresión">
                        + hs
                    </button>
                </div>

                ${p.notes ? `<div style="font-size: 11.5px; color: var(--text-secondary); background: rgba(255,255,255,0.03); border-radius: 6px; padding: 6px 9px;">📝 ${p.notes}</div>` : ''}

                <!-- Acciones -->
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.07);">
                    <div style="display: flex; gap: 5px; flex-wrap: wrap;">
                        ${fin.isInstallments && !fin.isFullyPaid ? `
                            <button type="button" class="btn btn-primary btn-small" onclick="openPrinterInstallmentModal('${p.id}')"
                                style="width: auto; padding: 5px 10px; font-size: 11.5px; background: linear-gradient(135deg, #8b5cf6, #0ea5e9); border: none;">
                                💳 Pagar Cuota ${fin.paidInst + 1}
                            </button>
                        ` : ''}
                        ${fin.isInstallments && fin.paidInst > 0 ? `
                            <button type="button" class="btn btn-secondary btn-small" onclick="undoPrinterInstallmentPayment('${p.id}')"
                                style="width: auto; padding: 5px 8px; font-size: 11px;" title="Deshacer última cuota marcada">
                                ↩️
                            </button>
                        ` : ''}
                        <button type="button" class="btn btn-secondary btn-small" onclick="openPrinterMaintenanceModal('${p.id}')"
                            style="width: auto; padding: 5px 9px; font-size: 11.5px; color: #38bdf8; border-color: rgba(56,189,248,0.3);">
                            🔧 Mant. (${maintLogsCount})
                        </button>
                    </div>
                    <div style="display: flex; gap: 5px; margin-left: auto;">
                        <button type="button" class="btn btn-secondary btn-small" onclick="openPrinterModal('${p.id}')"
                            style="width: auto; padding: 5px 8px; font-size: 11.5px;" title="Editar impresora y cuotas">
                            ✏️
                        </button>
                        <button type="button" class="btn btn-secondary btn-small" onclick="deletePrinter('${p.id}')"
                            style="width: auto; padding: 5px 8px; font-size: 11.5px; color: var(--danger); border-color: rgba(239,68,68,0.25);" title="Eliminar impresora">
                            🗑️
                        </button>
                    </div>
                </div>
            `;
            grid.appendChild(card);
        });
    }

    // 4. Render Consolidated Installments Table
    if (instTbody) {
        const financedPrinters = printers.filter(p => p.paymentType === 'installments');
        instTbody.innerHTML = '';

        if (financedPrinters.length === 0) {
            instTbody.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align:center;color:var(--text-secondary);padding:20px;">
                        🎉 Todas tus impresoras están pagadas al 100%.
                    </td>
                </tr>
            `;
        } else {
            let sumMonthly = 0;
            let sumPaid = 0;
            let sumRemaining = 0;

            financedPrinters.forEach(p => {
                const fin = getPrinterFinanceSummary(p);
                if (!fin.isFullyPaid) sumMonthly += fin.instAmount;
                sumPaid += fin.paidAmount;
                sumRemaining += fin.remainingAmount;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>
                        <strong style="color: white;">${p.brand} ${p.model}</strong>
                        ${p.arrivalLabel ? `<span style="display:block; font-size:11px; color:var(--text-secondary);">📅 ${p.arrivalLabel}</span>` : ''}
                    </td>
                    <td style="text-align:center;">
                        <span style="padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; ${getPrinterStatusPillStyle(p.status)}">${p.status}</span>
                    </td>
                    <td style="text-align:center;">
                        <strong style="color: ${fin.isFullyPaid ? '#34d399' : '#c084fc'};">${fin.paidInst} / ${fin.totalInst}</strong>
                        <span style="display:block; font-size:10.5px; color:var(--text-secondary);">Faltan ${fin.remainingInst} (${fin.pct}%)</span>
                    </td>
                    <td style="text-align:right; font-weight:700; color:#c084fc;">
                        ${fin.instAmount > 0 ? fmtMoney(fin.instAmount) : `<span style="color:#fbbf24; font-size:11.5px; cursor:pointer; text-decoration:underline;" onclick="openPrinterModal('${p.id}')">Cargar monto</span>`}
                    </td>
                    <td style="text-align:right; color:#34d399; font-weight:600;">${fmtMoney(fin.paidAmount)}</td>
                    <td style="text-align:right; color:${fin.remainingAmount > 0 ? '#fbbf24' : '#34d399'}; font-weight:700;">${fmtMoney(fin.remainingAmount)}</td>
                    <td style="text-align:center;">
                        ${!fin.isFullyPaid
                            ? `<button type="button" class="btn btn-secondary btn-small" onclick="openPrinterInstallmentModal('${p.id}')" style="width:auto; padding:4px 10px; font-size:11px; color:#c084fc; border-color:rgba(168,85,247,0.4);">💳 Pagar #${fin.paidInst + 1}</button>`
                            : `<span style="color:#34d399; font-weight:700; font-size:11.5px;">✅ Saldada</span>`
                        }
                    </td>
                `;
                instTbody.appendChild(tr);
            });

            const totalRow = document.createElement('tr');
            totalRow.style.background = 'rgba(168, 85, 247, 0.08)';
            totalRow.innerHTML = `
                <td colspan="3"><strong>TOTAL FINANCIACIÓN ACTIVA</strong></td>
                <td style="text-align:right;"><strong style="color:#c084fc;">${fmtMoney(sumMonthly)} / mes</strong></td>
                <td style="text-align:right;"><strong style="color:#34d399;">${fmtMoney(sumPaid)}</strong></td>
                <td style="text-align:right;"><strong style="color:#fbbf24;">${fmtMoney(sumRemaining)}</strong></td>
                <td></td>
            `;
            instTbody.appendChild(totalRow);
        }
    }
};

window.updatePrinterStatus = function (id, newStatus) {
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === id);
    if (!p) return;
    p.status = newStatus;
    if (newStatus !== 'En Camino' && p.arrivalLabel && p.arrivalLabel.toLowerCase().includes('llega')) {
        p.arrivalLabel = 'En taller';
    }
    saveStateToStorage();
    renderPrintersModule();
    updateDashboardData();
    showToast(`🖨️ ${p.brand} ${p.model}: estado actualizado a "${newStatus}".`);
};

window.quickAddPrinterHours = function (id) {
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === id);
    if (!p) return;
    const raw = prompt(`¿Cuántas horas de impresión querés sumar a ${p.brand} ${p.model}? (Actual: ${p.hoursUsed || 0} hs)`, '5');
    if (raw === null) return;
    const add = parseFloat(raw.replace(',', '.'));
    if (isNaN(add)) return;
    p.hoursUsed = Math.max(0, Number(((Number(p.hoursUsed) || 0) + add).toFixed(1)));
    saveStateToStorage();
    renderPrintersModule();
    showToast(`⏱️ ${p.brand} ${p.model}: ahora tiene ${p.hoursUsed} hs registradas.`);
};

window.openPrinterModal = function (printerId) {
    const modal = document.getElementById('modal-printer');
    if (!modal) return;
    const printers = ensureDefaultPrintersLoaded();
    const existing = printerId ? printers.find(x => x.id === printerId) : null;

    document.getElementById('printer-edit-id').value = existing ? existing.id : '';
    document.getElementById('modal-printer-title').textContent = existing
        ? `✏️ Editar ${existing.brand} ${existing.model}`
        : '🖨️ Registrar Nueva Impresora 3D';
    document.getElementById('btn-save-printer').textContent = existing ? 'Guardar Cambios' : 'Guardar Impresora';

    document.getElementById('printer-brand').value = existing ? (existing.brand || '') : '';
    document.getElementById('printer-model').value = existing ? (existing.model || '') : '';
    document.getElementById('printer-status').value = existing ? (existing.status || 'Disponible') : 'Disponible';
    document.getElementById('printer-nozzle').value = existing ? (existing.nozzle || '0.4 mm') : '0.4 mm';
    document.getElementById('printer-build-vol').value = existing ? (existing.buildVolume || '') : '';
    document.getElementById('printer-arrival-label').value = existing ? (existing.arrivalLabel || 'En taller') : 'En taller';
    document.getElementById('printer-hours').value = existing ? (existing.hoursUsed || 0) : 0;
    document.getElementById('printer-maint-interval').value = existing ? (existing.maintIntervalHours || 250) : 250;
    document.getElementById('printer-payment-type').value = existing ? (existing.paymentType || 'paid') : 'paid';
    document.getElementById('printer-total-cost').value = existing ? (existing.totalCost || 0) : 0;
    document.getElementById('printer-inst-total').value = existing ? (existing.installmentsTotal || 12) : 12;
    document.getElementById('printer-inst-paid').value = existing ? (existing.installmentsPaid ?? 0) : 0;
    document.getElementById('printer-inst-amount').value = existing ? (existing.installmentAmount || 0) : 0;
    document.getElementById('printer-notes').value = existing ? (existing.notes || '') : '';

    onPrinterPaymentTypeChange();
    modal.classList.add('active');
};

window.closePrinterModal = function () {
    const modal = document.getElementById('modal-printer');
    if (modal) modal.classList.remove('active');
};

window.onPrinterStatusModalChange = function () {
    const status = document.getElementById('printer-status')?.value;
    const lbl = document.getElementById('printer-arrival-date-lbl');
    if (lbl) {
        lbl.textContent = status === 'En Camino' ? '📦 Fecha Estimada Llegada' : '📅 Fecha Llegada / Compra';
    }
};

window.onPrinterPaymentTypeChange = function () {
    const payType = document.getElementById('printer-payment-type')?.value || 'paid';
    const paidBox = document.getElementById('printer-paid-total-box');
    const instBox = document.getElementById('printer-installments-box');
    if (paidBox) paidBox.style.display = payType === 'paid' ? 'block' : 'none';
    if (instBox) instBox.style.display = payType === 'installments' ? 'block' : 'none';
    if (payType === 'installments') updatePrinterInstallmentModalPreview();
};

window.updatePrinterInstallmentModalPreview = function () {
    const totalInst = Math.max(1, parseInt(document.getElementById('printer-inst-total')?.value || 12, 10) || 12);
    const paidInst = Math.min(totalInst, Math.max(0, parseInt(document.getElementById('printer-inst-paid')?.value || 0, 10) || 0));
    const instAmt = Math.max(0, parseFloat(document.getElementById('printer-inst-amount')?.value || 0) || 0);
    const totalFin = totalInst * instAmt;
    const remainingFin = Math.max(0, totalInst - paidInst) * instAmt;
    const bar = document.getElementById('printer-inst-preview-bar');
    if (bar) {
        const fmt = (n) => `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        bar.innerHTML = `
            <span>Total financiado (${totalInst} ctas): <strong style="color:white;">${fmt(totalFin)}</strong></span>
            <span>Restan ${Math.max(0, totalInst - paidInst)} ctas: <strong style="color:#fbbf24;">${fmt(remainingFin)}</strong></span>
        `;
    }
};

window.savePrinterModal = function () {
    const brand = (document.getElementById('printer-brand')?.value || '').trim();
    const model = (document.getElementById('printer-model')?.value || '').trim();
    if (!brand || !model) {
        alert('Por favor ingresa la Marca y el Modelo de la impresora.');
        return;
    }

    const editId = (document.getElementById('printer-edit-id')?.value || '').trim();
    const status = document.getElementById('printer-status')?.value || 'Disponible';
    const nozzle = (document.getElementById('printer-nozzle')?.value || '').trim();
    const buildVolume = (document.getElementById('printer-build-vol')?.value || '').trim();
    const arrivalLabel = (document.getElementById('printer-arrival-label')?.value || '').trim();
    const hoursUsed = Math.max(0, parseFloat(document.getElementById('printer-hours')?.value || 0) || 0);
    const maintIntervalHours = Math.max(20, parseInt(document.getElementById('printer-maint-interval')?.value || 250, 10) || 250);
    const paymentType = document.getElementById('printer-payment-type')?.value || 'paid';
    const totalCost = Math.max(0, parseFloat(document.getElementById('printer-total-cost')?.value || 0) || 0);
    const installmentsTotal = Math.max(1, parseInt(document.getElementById('printer-inst-total')?.value || 12, 10) || 12);
    const installmentsPaid = Math.min(installmentsTotal, Math.max(0, parseInt(document.getElementById('printer-inst-paid')?.value || 0, 10) || 0));
    const installmentAmount = Math.max(0, parseFloat(document.getElementById('printer-inst-amount')?.value || 0) || 0);
    const notes = (document.getElementById('printer-notes')?.value || '').trim();

    const printers = ensureDefaultPrintersLoaded();
    if (editId) {
        const existing = printers.find(x => x.id === editId);
        if (existing) {
            existing.brand = brand;
            existing.model = model;
            existing.status = status;
            existing.nozzle = nozzle;
            existing.buildVolume = buildVolume;
            existing.arrivalLabel = arrivalLabel;
            existing.hoursUsed = hoursUsed;
            existing.maintIntervalHours = maintIntervalHours;
            existing.paymentType = paymentType;
            existing.totalCost = paymentType === 'installments' ? (installmentsTotal * installmentAmount) : totalCost;
            existing.installmentsTotal = paymentType === 'installments' ? installmentsTotal : 1;
            existing.installmentsPaid = paymentType === 'installments' ? installmentsPaid : 1;
            existing.installmentAmount = paymentType === 'installments' ? installmentAmount : 0;
            existing.notes = notes;
        }
        showToast(`✅ ${brand} ${model} actualizada.`);
    } else {
        printers.push({
            id: `printer_${Date.now()}`,
            brand,
            model,
            status,
            nozzle,
            buildVolume,
            arrivalLabel,
            hoursUsed,
            maintIntervalHours,
            lastMaintHours: hoursUsed,
            paymentType,
            totalCost: paymentType === 'installments' ? (installmentsTotal * installmentAmount) : totalCost,
            installmentsTotal: paymentType === 'installments' ? installmentsTotal : 1,
            installmentsPaid: paymentType === 'installments' ? installmentsPaid : 1,
            installmentAmount: paymentType === 'installments' ? installmentAmount : 0,
            notes,
            maintenanceLogs: []
        });
        showToast(`🖨️ ${brand} ${model} agregada a tu flota.`);
    }

    saveStateToStorage();
    renderPrintersModule();
    updateDashboardData();
    closePrinterModal();
};

window.deletePrinter = function (id) {
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === id);
    if (!p) return;
    if (!confirm(`¿Seguro que deseas eliminar "${p.brand} ${p.model}" de tu listado de impresoras?`)) return;
    appState.printers = printers.filter(x => x.id !== id);
    saveStateToStorage();
    renderPrintersModule();
    updateDashboardData();
    showToast('Impresora eliminada.');
};

window.openPrinterInstallmentModal = function (id) {
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === id);
    if (!p) return;
    const fin = getPrinterFinanceSummary(p);
    if (fin.isFullyPaid) {
        showToast('Esta impresora ya tiene todas las cuotas pagas.');
        return;
    }

    const modal = document.getElementById('modal-printer-installment');
    if (!modal) return;
    document.getElementById('inst-pay-printer-id').value = p.id;
    document.getElementById('inst-pay-printer-name').textContent = `${p.brand} ${p.model}`;
    document.getElementById('inst-pay-progress-text').textContent = `Registrando cuota #${fin.paidInst + 1} de ${fin.totalInst} (quedarán ${Math.max(0, fin.remainingInst - 1)} pendientes)`;
    document.getElementById('inst-pay-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('inst-pay-amount').value = fin.instAmount > 0 ? fin.instAmount.toFixed(2) : '';
    document.getElementById('inst-pay-add-to-cash').checked = fin.instAmount > 0;
    modal.classList.add('active');
};

window.closePrinterInstallmentModal = function () {
    const modal = document.getElementById('modal-printer-installment');
    if (modal) modal.classList.remove('active');
};

window.confirmPrinterInstallmentPayment = function () {
    const id = document.getElementById('inst-pay-printer-id')?.value;
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === id);
    if (!p) return;

    const totalInst = Math.max(1, parseInt(p.installmentsTotal || 12, 10) || 12);
    const nextPaid = Math.min(totalInst, (parseInt(p.installmentsPaid || 0, 10) || 0) + 1);
    const payDate = document.getElementById('inst-pay-date')?.value || new Date().toISOString().split('T')[0];
    const payAmount = Math.max(0, parseFloat(document.getElementById('inst-pay-amount')?.value || 0) || 0);
    const addToCash = document.getElementById('inst-pay-add-to-cash')?.checked === true;

    p.installmentsPaid = nextPaid;
    if (payAmount > 0 && !(Number(p.installmentAmount) > 0)) {
        p.installmentAmount = Number(payAmount.toFixed(2));
        p.totalCost = Number((payAmount * totalInst).toFixed(2));
    }

    if (addToCash && payAmount > 0) {
        if (!Array.isArray(appState.cashMovements)) appState.cashMovements = [];
        appState.cashMovements.unshift({
            id: `cmov_inst_${Date.now()}`,
            type: 'expense',
            date: payDate,
            category: 'Cuotas Impresoras',
            description: `Cuota ${nextPaid}/${totalInst} — ${p.brand} ${p.model}`,
            amount: Number(payAmount.toFixed(2))
        });
    }

    saveStateToStorage();
    renderPrintersModule();
    if (typeof renderCashModule === 'function') renderCashModule();
    updateDashboardData();
    closePrinterInstallmentModal();
    showToast(`✅ Cuota ${nextPaid}/${totalInst} de ${p.brand} ${p.model} registrada.${addToCash && payAmount > 0 ? ' (Cargada en Caja)' : ''}`);
};

window.undoPrinterInstallmentPayment = function (id) {
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === id);
    if (!p) return;
    const cur = parseInt(p.installmentsPaid || 0, 10) || 0;
    if (cur <= 0) return;
    if (!confirm(`¿Deshacer la cuota #${cur} de ${p.brand} ${p.model} y volver a ${cur - 1}/${p.installmentsTotal}?`)) return;
    p.installmentsPaid = cur - 1;
    saveStateToStorage();
    renderPrintersModule();
    updateDashboardData();
    showToast(`↩️ Cuotas pagas de ${p.brand} ${p.model}: ${p.installmentsPaid}/${p.installmentsTotal}.`);
};

window.openPrinterMaintenanceModal = function (id) {
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === id);
    if (!p) return;

    const modal = document.getElementById('modal-printer-maintenance');
    if (!modal) return;
    document.getElementById('maint-printer-id').value = p.id;
    document.getElementById('maint-modal-title').textContent = `🔧 Mantenimiento — ${p.brand} ${p.model}`;
    document.getElementById('maint-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('maint-type').value = 'Limpieza / Lubricación';
    document.getElementById('maint-cost').value = '0';
    document.getElementById('maint-desc').value = '';
    document.getElementById('maint-add-to-cash').checked = true;

    renderPrinterMaintenanceHistory(p);
    modal.classList.add('active');
};

window.closePrinterMaintenanceModal = function () {
    const modal = document.getElementById('modal-printer-maintenance');
    if (modal) modal.classList.remove('active');
};

function renderPrinterMaintenanceHistory(printer) {
    const listEl = document.getElementById('maint-history-list');
    if (!listEl) return;
    const logs = Array.isArray(printer.maintenanceLogs) ? printer.maintenanceLogs : [];
    if (logs.length === 0) {
        listEl.innerHTML = `<div style="text-align:center; color:var(--text-secondary); font-size:12px; padding:16px; border:1px dashed var(--border-color); border-radius:8px;">Todavía no hay mantenimientos registrados para este equipo.</div>`;
        return;
    }

    listEl.innerHTML = '';
    logs.forEach(log => {
        const div = document.createElement('div');
        div.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 10px; background:rgba(10,12,16,0.55); border:1px solid var(--border-color); border-radius:8px;';
        div.innerHTML = `
            <div style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                    <span style="font-size:11px; color:var(--text-secondary);">📅 ${formatDateDisplay(log.date)}</span>
                    <span style="font-size:10.5px; padding:2px 7px; border-radius:999px; background:rgba(56,189,248,0.14); color:#38bdf8; font-weight:700;">${log.type}</span>
                    ${log.hoursAtMaint ? `<span style="font-size:10.5px; color:var(--text-secondary);">⏱️ ${log.hoursAtMaint} hs</span>` : ''}
                </div>
                <strong style="font-size:12.5px; color:white; display:block; margin-top:3px;">${log.description}</strong>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                ${Number(log.cost) > 0 ? `<strong style="font-size:12.5px; color:#f87171;">$ ${Number(log.cost).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>` : ''}
                <button type="button" class="btn btn-secondary btn-small" onclick="deletePrinterMaintenanceLog('${printer.id}', '${log.id}')" style="width:auto; padding:3px 7px; font-size:11px; color:var(--danger); border-color:rgba(239,68,68,0.25);">🗑️</button>
            </div>
        `;
        listEl.appendChild(div);
    });
}

window.savePrinterMaintenanceLog = function () {
    const printerId = document.getElementById('maint-printer-id')?.value;
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === printerId);
    if (!p) return;

    const date = document.getElementById('maint-date')?.value || new Date().toISOString().split('T')[0];
    const type = document.getElementById('maint-type')?.value || 'Mantenimiento';
    const cost = Math.max(0, parseFloat(document.getElementById('maint-cost')?.value || 0) || 0);
    const description = (document.getElementById('maint-desc')?.value || '').trim();
    const addToCash = document.getElementById('maint-add-to-cash')?.checked === true;

    if (!description) {
        alert('Por favor escribí una breve descripción del mantenimiento o repuesto.');
        return;
    }

    if (!Array.isArray(p.maintenanceLogs)) p.maintenanceLogs = [];
    p.maintenanceLogs.unshift({
        id: `maint_${Date.now()}`,
        date,
        type,
        description,
        cost: Number(cost.toFixed(2)),
        hoursAtMaint: Number(p.hoursUsed || 0)
    });
    p.lastMaintHours = Number(p.hoursUsed || 0);

    if (addToCash && cost > 0) {
        if (!Array.isArray(appState.cashMovements)) appState.cashMovements = [];
        appState.cashMovements.unshift({
            id: `cmov_maint_${Date.now()}`,
            type: 'expense',
            date,
            category: 'Mantenimiento / Repuestos',
            description: `${p.brand} ${p.model}: ${description}`,
            amount: Number(cost.toFixed(2))
        });
    }

    saveStateToStorage();
    renderPrinterMaintenanceHistory(p);
    renderPrintersModule();
    if (typeof renderCashModule === 'function') renderCashModule();
    document.getElementById('maint-desc').value = '';
    document.getElementById('maint-cost').value = '0';
    showToast(`🔧 Mantenimiento registrado para ${p.brand} ${p.model}.`);
};

window.deletePrinterMaintenanceLog = function (printerId, logId) {
    const printers = ensureDefaultPrintersLoaded();
    const p = printers.find(x => x.id === printerId);
    if (!p || !Array.isArray(p.maintenanceLogs)) return;
    if (!confirm('¿Eliminar este registro de mantenimiento?')) return;
    p.maintenanceLogs = p.maintenanceLogs.filter(l => l.id !== logId);
    saveStateToStorage();
    renderPrinterMaintenanceHistory(p);
    renderPrintersModule();
};

// Automatically run auth check on startup
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        if (typeof initAuth === 'function') initAuth();
    });
} else {
    if (typeof initAuth === 'function') initAuth();
}

