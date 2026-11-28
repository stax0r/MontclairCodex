import {
    state,
    setCategory,
    setCodexCategory,
    setSearchQuery,
    setCodexSearchQuery,
    setCodexIngredientSearchQuery,
    setAdminIngredientSearchQuery,
    addSatchelItem,
    removeSatchelItem,
    setSatchelItemQuantity,
    clearSatchel,
    addWeighingScaleItem,
    removeWeighingScaleItem,
    setWeighingScaleItemQuantity,
    clearWeighingScale,
    addBatchItem,
    removeBatchItem,
    clearBatchQueue
} from "./state.js";
import {
    loginUser,
    logoutUser,
    createPotion,
    createIngredient,
    updatePotion,
    updateIngredient,
    increaseIngredientStock,
    dispatchOrder,
    generateOrderId,
    deletePotion,
    deleteIngredient,
    brewBatch
} from "./services.js";
import {
    calculatePotionCost,
    calculateRecipeCost,
    expandRecipeRequirements,
    getPotionIngredientId,
    getPotionRecipes,
    getReferencedPotionId
} from "./recipes.js";

function escapeHTML(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getDataStatusMessage(label, loaded, error) {
    if (error) {
        return `<p role="alert" class="col-span-full text-sm text-red-300">Could not load ${escapeHTML(label)}: ${escapeHTML(error)}</p>`;
    }
    if (!loaded) {
        return `<div role="status" class="col-span-full flex items-center gap-3 text-sm text-zinc-400"><span aria-hidden="true" class="h-4 w-4 animate-spin rounded-full border-2 border-zinc-700 border-t-purple-400"></span>Loading ${escapeHTML(label)}...</div>`;
    }
    return '';
}

function sortEntriesByName(entries) {
    return entries.sort((left, right) => String(left[1].name || '')
        .localeCompare(String(right[1].name || ''), undefined, { sensitivity: 'base' }));
}

function getIngredientDescription(ingredient) {
    if (typeof ingredient.description === 'string' && ingredient.description.trim()) {
        return ingredient.description.trim();
    }
    return typeof ingredient.locations === 'string' ? ingredient.locations.trim() : '';
}

function renderIngredientPrice(price, priceClass) {
    const numericPrice = Number(price);
    if (Number.isFinite(numericPrice) && numericPrice > 0) {
        return `<span class="${priceClass}">${numericPrice}g / unit</span>`;
    }
    return '<span class="text-right text-xs text-zinc-500">No fair price found yet</span>';
}

function getWantedIngredientUnitPrice(suggestedPrice) {
    const numericPrice = Number(suggestedPrice);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) return null;
    return Number((numericPrice * 3 / 5).toFixed(2));
}

function renderWantedIngredientPrice(suggestedPrice) {
    const price = getWantedIngredientUnitPrice(suggestedPrice);
    return price === null
        ? '<span class="text-right text-xs text-zinc-500">No fair price found yet</span>'
        : `<span class="font-mono text-sm text-purple-300">${price.toFixed(2)}g / unit</span>`;
}

function getIngredientDescriptionOrPlaceholder(ingredient) {
    return getIngredientDescription(ingredient) || 'No description has been recorded for this ingredient yet.';
}

function getRecipeIngredientName(ingredientId) {
    const potionId = getReferencedPotionId(ingredientId);
    if (potionId) {
        return `${state.potions[potionId]?.name || 'Unknown potion'} · crafted`;
    }
    return state.ingredients[ingredientId]?.name || 'Unknown ingredient';
}

let recipeRowId = 0;
let isUserSignedIn = false;
let pendingDelete = null;
let isBatchBrewing = false;
let pendingOrder = null;

// ==========================================
// TOAST SYSTEM
// ==========================================
export function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast-item toast-${type}`;
    toast.innerText = message;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('toast-fade-out');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ==========================================
// MODALS & NAVIGATION
// ==========================================
export function openModal(id) {
    document.getElementById(id)?.showModal();
}

export function closeModal(id) {
    document.getElementById(id)?.close();
}

function activateTab(activeTab, inactiveTab, activeView, inactiveView) {
    document.body.dataset.theme = activeTab.id === 'tab-codex' ? 'codex' : 'store';
    activeTab.classList.add('active', 'text-white');
    activeTab.classList.remove('text-zinc-500');
    inactiveTab.classList.remove('active', 'text-white');
    inactiveTab.classList.add('text-zinc-500');
    activeView.classList.remove('hidden');
    inactiveView.classList.add('hidden');
    document.getElementById('view-admin')?.classList.add('hidden');
}

function activatePanelTab(activeTab, inactiveTab, activePanel, inactivePanel) {
    activeTab.classList.add('active', 'text-white');
    activeTab.classList.remove('text-zinc-500');
    activeTab.setAttribute('aria-selected', 'true');
    inactiveTab.classList.remove('active', 'text-white');
    inactiveTab.classList.add('text-zinc-500');
    inactiveTab.setAttribute('aria-selected', 'false');
    activePanel.classList.remove('hidden');
    inactivePanel.classList.add('hidden');
}

function openAdminPage() {
    if (!isUserSignedIn) return;

    document.body.dataset.theme = 'store';
    document.getElementById('tab-store')?.classList.remove('active', 'text-white');
    document.getElementById('tab-store')?.classList.add('text-zinc-500');
    document.getElementById('tab-codex')?.classList.remove('active', 'text-white');
    document.getElementById('tab-codex')?.classList.add('text-zinc-500');
    document.getElementById('view-store')?.classList.add('hidden');
    document.getElementById('view-codex')?.classList.add('hidden');
    document.getElementById('view-admin')?.classList.remove('hidden');
}

export function updateAuthUI(user) {
    const btnLogin = document.getElementById('btn-open-login');
    const loggedInView = document.getElementById('logged-in-view');
    const adminAccess = document.getElementById('admin-access');
    isUserSignedIn = Boolean(user);

    if (user) {
        btnLogin?.classList.add('hidden');
        loggedInView?.classList.remove('hidden');
        adminAccess?.classList.remove('hidden');
        closeModal('modal-login');
    } else {
        btnLogin?.classList.remove('hidden');
        loggedInView?.classList.add('hidden');
        adminAccess?.classList.add('hidden');
        if (!document.getElementById('view-admin')?.classList.contains('hidden')) {
            activateTab(
                document.getElementById('tab-store'),
                document.getElementById('tab-codex'),
                document.getElementById('view-store'),
                document.getElementById('view-codex')
            );
        }
    }
}

// ==========================================
// RENDERERS
// ==========================================
export function renderStore() {
    const grid = document.getElementById('catalog-grid');
    const filters = document.getElementById('category-filters');
    if (!grid || !filters) return;

    const dataStatus = getDataStatusMessage('potions', state.potionsLoaded, state.potionsLoadError);
    if (dataStatus) {
        filters.innerHTML = '';
        grid.innerHTML = dataStatus;
        return;
    }

    const potionArray = Object.entries(state.potions)
        .map(([id, p]) => ({ id, ...p }))
        .filter((p) => !p.hidden)
        .sort((left, right) => {
            const priceDifference = (Number.isFinite(left.salePrice) ? left.salePrice : 0) -
                (Number.isFinite(right.salePrice) ? right.salePrice : 0);
            return priceDifference || String(left.name || '').localeCompare(String(right.name || ''), undefined, { sensitivity: 'base' });
        });
    const storefrontPotions = potionArray;
    const categories = ['All', ...new Set(storefrontPotions.map((p) => p.category || 'General'))];
    if (!categories.includes(state.selectedCategory)) setCategory('All');

    filters.innerHTML = categories.map((cat) => `
        <button type="button" class="px-3 py-1 text-xs rounded-full border ${state.selectedCategory === cat ? 'bg-purple-900 border-purple-700 text-white' : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'} cat-filter" data-cat="${escapeHTML(cat)}">
            ${escapeHTML(cat)}
        </button>
    `).join('');

    let filtered = storefrontPotions;
    if (state.selectedCategory !== 'All') {
        filtered = filtered.filter((p) => (p.category || 'General') === state.selectedCategory);
    }
    if (state.searchQuery) {
        filtered = filtered.filter((p) => p.name.toLowerCase().includes(state.searchQuery));
    }

    if (filtered.length === 0) {
        grid.innerHTML = `<p class="text-zinc-500 text-sm col-span-full">No potions found.</p>`;
        return;
    }

    grid.innerHTML = filtered.map((p) => `
        <article class="potion-card">
            <div class="potion-card__main">
                <div class="potion-card__heading-row">
                    <div class="min-w-0">
                        <p class="potion-card__category">${escapeHTML(p.category || 'General')}</p>
                        <h3 class="potion-card__title">${escapeHTML(p.name)}</h3>
                    </div>
                    <span class="potion-card__price">${p.salePrice || 0}g</span>
                </div>
                ${p.description ? `<p class="potion-card__description">${escapeHTML(p.description)}</p>` : ''}
            </div>
            <div class="potion-card__footer flex gap-2">
                <div class="flex items-center rounded border border-zinc-800 bg-zinc-950">
                    <button type="button" data-action="adjust-store-quantity" data-delta="-1" aria-label="Decrease quantity of ${escapeHTML(p.name)}" class="px-2 py-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white">−</button>
                    <input type="number" min="1" step="1" value="1" aria-label="Quantity of ${escapeHTML(p.name)}" class="w-12 bg-transparent px-1 py-1.5 text-sm text-center">
                    <button type="button" data-action="adjust-store-quantity" data-delta="1" aria-label="Increase quantity of ${escapeHTML(p.name)}" class="px-2 py-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white">+</button>
                </div>
                <button type="button" data-action="add-satchel" data-id="${escapeHTML(p.id)}" class="flex-1 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 py-1.5 rounded text-sm text-zinc-200 transition-colors">Add to Satchel</button>
            </div>
        </article>
    `).join('');
}

function renderSatchelSummary() {
    const floatBtn = document.getElementById('floating-satchel');
    const countSpan = document.getElementById('satchel-count');
    const totalSpan = document.getElementById('satchel-total');
    const totalQty = state.satchel.reduce((sum, item) => sum + item.qty, 0);

    if (totalQty > 0) floatBtn?.classList.remove('hidden');
    else floatBtn?.classList.add('hidden');
    if (countSpan) countSpan.innerText = totalQty;
    updateFloatingActionLayout();

    const totalCost = state.satchel.reduce((sum, item) => {
        const potion = state.potions[item.id];
        return potion ? sum + (potion.salePrice || 0) * item.qty : sum;
    }, 0);
    if (totalSpan) totalSpan.innerText = totalCost.toFixed(1);
}

function renderWeighingScaleSummary() {
    const floatButton = document.getElementById('floating-weighing-scale');
    const count = document.getElementById('weighing-scale-count');
    const totalQuantity = state.weighingScale.reduce((sum, item) => sum + item.qty, 0);

    floatButton?.classList.toggle('hidden', totalQuantity === 0);
    if (count) count.innerText = totalQuantity;
    updateFloatingActionLayout();
}

function updateFloatingActionLayout() {
    const satchelButton = document.getElementById('floating-satchel');
    const scaleButton = document.getElementById('floating-weighing-scale');
    const satchelVisible = satchelButton && !satchelButton.classList.contains('hidden');
    const scaleVisible = scaleButton && !scaleButton.classList.contains('hidden');

    scaleButton?.classList.toggle('bottom-6', !satchelVisible);
    scaleButton?.classList.toggle('bottom-24', Boolean(satchelVisible));

    document.body.dataset.floatingActions = satchelVisible && scaleVisible
        ? 'stacked'
        : satchelVisible || scaleVisible
            ? 'single'
            : 'none';
}

function getWeighingScaleLineDetails(item) {
    const ingredient = state.ingredients[item.id];
    const unitPrice = ingredient ? getWantedIngredientUnitPrice(ingredient.price) : null;
    const rawLineTotal = unitPrice === null ? null : unitPrice * item.qty;
    const lineTotal = rawLineTotal !== null && Number.isFinite(rawLineTotal)
        ? Number(rawLineTotal.toFixed(2))
        : null;

    return { ingredient, unitPrice, lineTotal };
}

function updateWeighingScaleTotals() {
    const itemsList = document.getElementById('weighing-scale-items');
    const totalLabel = document.getElementById('weighing-scale-total-label');
    const totalSpan = document.getElementById('weighing-scale-total');
    const note = document.getElementById('weighing-scale-note');
    if (!itemsList || !totalLabel || !totalSpan || !note) return;

    let totalOffer = 0;
    let hasUnpricedItems = false;
    state.weighingScale.forEach((item, index) => {
        const { lineTotal } = getWeighingScaleLineDetails(item);
        const lineTotalSpan = itemsList.querySelector(`[data-weighing-scale-entry="${index}"] [data-line-total]`);
        if (lineTotalSpan) {
            lineTotalSpan.innerText = lineTotal === null ? '—' : `${lineTotal.toFixed(2)}g`;
        }

        if (lineTotal === null) {
            hasUnpricedItems = true;
        } else {
            totalOffer += lineTotal;
        }
    });

    totalLabel.innerText = hasUnpricedItems ? 'Known offer subtotal' : 'Total offer';
    totalSpan.innerText = Number.isFinite(totalOffer) ? totalOffer.toFixed(2) : '—';
    note.hidden = !hasUnpricedItems;
    note.innerText = hasUnpricedItems
        ? 'Items without a fair price are excluded from the subtotal.'
        : '';
}

function updateWeighingScaleQuantityFromInput(input) {
    const index = Number(input.dataset.index);
    const quantity = Number(input.value);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !state.weighingScale[index]) return false;

    setWeighingScaleItemQuantity(index, quantity);
    const decreaseButton = input.parentElement.querySelector('[data-action="adjust-weighing-scale-quantity"][data-delta="-1"]');
    if (decreaseButton) decreaseButton.disabled = quantity <= 1;
    renderWeighingScaleSummary();
    updateWeighingScaleTotals();
    return true;
}

export function renderWeighingScale() {
    const itemsList = document.getElementById('weighing-scale-items');
    const totalLabel = document.getElementById('weighing-scale-total-label');
    const totalSpan = document.getElementById('weighing-scale-total');
    const note = document.getElementById('weighing-scale-note');
    renderWeighingScaleSummary();
    if (!itemsList || !totalLabel || !totalSpan || !note) return;

    if (state.weighingScale.length === 0) {
        itemsList.innerHTML = '<p class="text-zinc-500 text-sm">Weighing Scale is empty.</p>';
        totalLabel.innerText = 'Total offer';
        totalSpan.innerText = '0.00';
        note.hidden = true;
        return;
    }

    let totalOffer = 0;
    let hasUnpricedItems = false;
    itemsList.innerHTML = state.weighingScale.map((item, index) => {
        const { ingredient, unitPrice, lineTotal } = getWeighingScaleLineDetails(item);
        if (lineTotal === null || !Number.isFinite(lineTotal)) {
            hasUnpricedItems = true;
        } else {
            totalOffer += lineTotal;
        }

        return `
            <div data-weighing-scale-entry="${index}" class="flex flex-col gap-3 bg-zinc-950 border border-zinc-800 p-3 rounded sm:flex-row sm:items-center sm:justify-between">
                <div class="min-w-0 flex-1">
                    <p class="font-semibold text-sm">${escapeHTML(ingredient?.name || 'Unavailable ingredient')}</p>
                    <p class="text-xs text-zinc-500">${unitPrice === null ? 'No fair price found yet' : `${unitPrice.toFixed(2)}g / unit`}</p>
                </div>
                <div class="flex items-center justify-between gap-3 sm:justify-end">
                    <div class="flex items-center rounded border border-zinc-800 bg-zinc-900">
                        <button type="button" data-action="adjust-weighing-scale-quantity" data-index="${index}" data-delta="-1" aria-label="Decrease ${escapeHTML(ingredient?.name || 'ingredient')} quantity" ${item.qty <= 1 ? 'disabled' : ''} class="px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">−</button>
                        <input type="number" min="1" step="1" value="${item.qty}" data-action="set-weighing-scale-quantity" data-index="${index}" aria-label="Quantity of ${escapeHTML(ingredient?.name || 'ingredient')} to sell" class="w-12 bg-transparent px-1 py-1 text-sm text-center">
                        <button type="button" data-action="adjust-weighing-scale-quantity" data-index="${index}" data-delta="1" aria-label="Increase ${escapeHTML(ingredient?.name || 'ingredient')} quantity" class="px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-white">+</button>
                    </div>
                    <span data-line-total class="text-sm font-mono text-purple-400">${lineTotal === null || !Number.isFinite(lineTotal) ? '—' : `${lineTotal.toFixed(2)}g`}</span>
                    <button type="button" data-action="remove-weighing-scale" data-index="${index}" aria-label="Remove ${escapeHTML(ingredient?.name || 'ingredient')} from weighing scale" class="text-red-500 hover:text-red-400 font-bold px-2">✕</button>
                </div>
            </div>
        `;
    }).join('');

    totalLabel.innerText = hasUnpricedItems ? 'Known offer subtotal' : 'Total offer';
    totalSpan.innerText = Number.isFinite(totalOffer) ? totalOffer.toFixed(2) : '—';
    note.hidden = !hasUnpricedItems;
    note.innerText = hasUnpricedItems
        ? 'Items without a fair price are excluded from the subtotal.'
        : '';
}

function adjustQuantityInput(button) {
    const input = button.parentElement.querySelector('input[type="number"]');
    const currentQuantity = Number(input.value);
    const baseQuantity = Number.isSafeInteger(currentQuantity) && currentQuantity >= 1 ? currentQuantity : 1;
    const updatedQuantity = baseQuantity + Number(button.dataset.delta);
    if (!Number.isSafeInteger(updatedQuantity)) {
        showToast('Quantity is too large.', 'error');
        return;
    }
    input.value = Math.max(1, updatedQuantity);
}

function updateSatchelQuantityFromInput(input) {
    const index = Number(input.dataset.index);
    const quantity = Number(input.value);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !state.satchel[index]) return false;

    setSatchelItemQuantity(index, quantity);
    const item = state.satchel[index];
    const potion = state.potions[item.id];
    const entry = input.closest('[data-satchel-entry]');
    if (potion && entry) {
        entry.querySelector('[data-line-total]').innerText = `${(potion.salePrice || 0) * quantity}g`;
    }
    renderSatchelSummary();
    return true;
}

export function renderSatchel() {
    const itemsDiv = document.getElementById('satchel-items');
    renderSatchelSummary();
    if (!itemsDiv) return;

    if (state.satchel.length === 0) {
        itemsDiv.innerHTML = `<p class="text-zinc-500 text-sm">Satchel is empty.</p>`;
        return;
    }

    itemsDiv.innerHTML = state.satchel.map((item, index) => {
        const p = state.potions[item.id];
        if (!p) return '';
        const lineTotal = (p.salePrice || 0) * item.qty;

        return `
            <div data-satchel-entry class="flex flex-col gap-3 bg-zinc-950 border border-zinc-800 p-2 rounded sm:flex-row sm:items-center sm:justify-between">
                <div class="flex-1">
                    <div class="font-bold text-sm">${escapeHTML(p.name)}</div>
                    <div class="text-xs text-zinc-500">${p.salePrice}g each</div>
                </div>
                <div class="flex items-center gap-3">
                    <div class="flex items-center rounded border border-zinc-800 bg-zinc-900">
                        <button type="button" data-action="adjust-satchel-quantity" data-index="${index}" data-delta="-1" aria-label="Decrease ${escapeHTML(p.name)} quantity" ${item.qty <= 1 ? 'disabled' : ''} class="px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">−</button>
                        <input type="number" min="1" step="1" value="${item.qty}" data-action="set-satchel-quantity" data-index="${index}" aria-label="Quantity of ${escapeHTML(p.name)} in satchel" class="w-12 bg-transparent px-1 py-1 text-sm text-center">
                        <button type="button" data-action="adjust-satchel-quantity" data-index="${index}" data-delta="1" aria-label="Increase ${escapeHTML(p.name)} quantity" class="px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-white">+</button>
                    </div>
                    <span data-line-total class="text-sm font-mono text-purple-400">${lineTotal}g</span>
                    <button type="button" data-action="remove-satchel" data-index="${index}" class="text-red-500 hover:text-red-400 font-bold px-2">✕</button>
                </div>
            </div>
        `;
    }).join('');
}

export function renderPriceList() {
    const priceList = document.getElementById('price-list');
    if (!priceList) return;

    const dataStatus = getDataStatusMessage('ingredients', state.ingredientsLoaded, state.ingredientsLoadError);
    if (dataStatus) {
        priceList.innerHTML = dataStatus;
        return;
    }

    const allIngredients = [
        ...Object.entries(state.ingredients).map(([id, ingredient]) => ({
            id,
            name: String(ingredient.name || ''),
            description: getIngredientDescriptionOrPlaceholder(ingredient),
            price: renderIngredientPrice(ingredient.price, 'text-sm font-mono text-purple-400'),
            crafted: false
        })),
        ...Object.entries(state.potions)
            .filter(([, potion]) => potion.usableAsIngredient === true)
            .map(([id, potion]) => {
                const cost = calculatePotionCost(id, state.ingredients, state.potions);
                return {
                    id: getPotionIngredientId(id),
                    name: String(potion.name || ''),
                    description: potion.description || 'Crafted from its recipe using the listed base ingredients.',
                    price: `<span class="text-sm font-mono text-purple-400">${cost === null ? 'Cost unknown' : `${formatGold(cost)} max cost`}</span>`,
                    crafted: true
                };
            })
    ];
    const ings = allIngredients.filter((ingredient) => (
        !state.codexIngredientSearchQuery ||
        ingredient.name.toLowerCase().includes(state.codexIngredientSearchQuery)
    )).sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
    if (ings.length === 0) {
        priceList.innerHTML = `<p class="text-zinc-500 text-sm col-span-full">${allIngredients.length ? 'No ingredients match your search.' : 'No ingredients logged yet.'}</p>`;
        return;
    }

    priceList.innerHTML = ings.map((ingredient) => `
        <article class="ingredient-card">
            <div class="ingredient-card__main">
                <div class="ingredient-card__heading-row">
                    <h3 class="ingredient-card__title">${escapeHTML(ingredient.name)}</h3>
                    ${ingredient.crafted ? '<span class="ingredient-card__tag">Crafted potion</span>' : ''}
                    ${ingredient.price}
                </div>
                <p class="ingredient-card__description">${escapeHTML(ingredient.description)}</p>
            </div>
            <button type="button" data-action="show-ingredient-details" data-id="${escapeHTML(ingredient.id)}" aria-label="More details about ${escapeHTML(ingredient.name)}" class="ingredient-card__details">
                <span>More details</span>
                <span aria-hidden="true">›</span>
            </button>
        </article>
    `).join('');
}

export function renderStoreIngredients() {
    const ingredientList = document.getElementById('store-ingredient-list');
    if (!ingredientList) return;

    const dataStatus = getDataStatusMessage('ingredients', state.ingredientsLoaded, state.ingredientsLoadError);
    if (dataStatus) {
        ingredientList.innerHTML = dataStatus;
        return;
    }

    const lowStockIngredients = sortEntriesByName(Object.entries(state.ingredients).filter(([, ingredient]) => {
        const stock = Number.isSafeInteger(ingredient.stock) ? ingredient.stock : 0;
        const threshold = Number.isSafeInteger(ingredient.restockThreshold) ? ingredient.restockThreshold : 0;
        return stock < threshold || ingredient.alwaysBuying === true;
    }));

    if (lowStockIngredients.length === 0) {
        ingredientList.innerHTML = "<p class=\"text-zinc-500 text-sm col-span-full\">The store isn't buying anything right now.</p>";
        return;
    }

    ingredientList.innerHTML = lowStockIngredients.map(([id, ingredient]) => `
            <article class="ingredient-card">
                <div class="ingredient-card__main">
                    <div class="ingredient-card__heading-row">
                        <h3 class="ingredient-card__title">${escapeHTML(ingredient.name)}</h3>
                        ${ingredient.alwaysBuying === true ? '<span class="ingredient-card__tag">Always buying</span>' : ''}
                        ${renderWantedIngredientPrice(ingredient.price)}
                    </div>
                    <p class="ingredient-card__description">${escapeHTML(getIngredientDescriptionOrPlaceholder(ingredient))}</p>
                </div>
                <div class="ingredient-card__footer">
                    <button type="button" data-action="add-weighing-scale" data-id="${escapeHTML(id)}" class="w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm font-semibold text-zinc-200 hover:bg-zinc-700">Add to Weighing Scale</button>
                </div>
            </article>
    `).join('');
}

export function renderCodexPotions() {
    const potionList = document.getElementById('codex-potion-list');
    const filters = document.getElementById('codex-category-filters');
    if (!potionList || !filters) return;

    const dataError = state.potionsLoadError || state.ingredientsLoadError;
    const errorLabel = state.potionsLoadError ? 'potions' : 'ingredients';
    const dataStatus = getDataStatusMessage(
        errorLabel,
        state.potionsLoaded && state.ingredientsLoaded,
        dataError
    );
    if (dataStatus) {
        filters.innerHTML = '';
        potionList.innerHTML = dataStatus;
        return;
    }

    const visiblePotions = Object.entries(state.potions).filter(([, potion]) => !potion.hideFromCodex);
    const categories = ['All', ...new Set(visiblePotions.map(([, potion]) => potion.category || 'General'))];
    if (!categories.includes(state.selectedCodexCategory)) setCodexCategory('All');

    filters.innerHTML = categories.map((category) => `
        <button type="button" class="px-3 py-1 text-xs rounded-full border ${state.selectedCodexCategory === category ? 'bg-purple-900 border-purple-700 text-white' : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'} codex-cat-filter" data-cat="${escapeHTML(category)}">
            ${escapeHTML(category)}
        </button>
    `).join('');

    const categoryPotions = state.selectedCodexCategory === 'All'
        ? visiblePotions
        : visiblePotions.filter(([, potion]) => (potion.category || 'General') === state.selectedCodexCategory);
    const filteredPotions = sortEntriesByName(categoryPotions.filter(([, potion]) => (
        !state.codexSearchQuery || String(potion.name || '').toLowerCase().includes(state.codexSearchQuery)
    )));
    if (filteredPotions.length === 0) {
        potionList.innerHTML = !visiblePotions.length
            ? '<p class="text-zinc-500 text-sm col-span-full">No recipes logged yet.</p>'
            : categoryPotions.length === 0
                ? '<p class="text-zinc-500 text-sm col-span-full">No recipes found in this category.</p>'
                : '<p class="text-zinc-500 text-sm col-span-full">No recipes match your search.</p>';
        return;
    }

    potionList.innerHTML = filteredPotions.map(([id, potion]) => {
        return `
            <article class="potion-card">
                <div class="potion-card__main">
                    <div class="potion-card__heading-row">
                        <div class="min-w-0">
                            <p class="potion-card__category">${escapeHTML(potion.category || 'General')}</p>
                            <h3 class="potion-card__title">${escapeHTML(potion.name)}</h3>
                        </div>
                    </div>
                    <p class="potion-card__description">${escapeHTML(potion.description || 'No description provided.')}</p>
                </div>
                <button type="button" data-action="show-potion-details" data-id="${escapeHTML(id)}" aria-label="More details about ${escapeHTML(potion.name)}" class="potion-card__details">
                    <span>More details</span>
                    <span aria-hidden="true">›</span>
                </button>
            </article>
        `;
    }).join('');
}

export function renderInventory() {
    const potionList = document.getElementById('potion-inventory');
    const ingredientList = document.getElementById('ingredient-inventory');
    const potionCount = document.getElementById('potion-count');
    const ingredientCount = document.getElementById('ingredient-stock-count');
    const adminPotionStat = document.getElementById('admin-stat-potions');
    const adminIngredientStat = document.getElementById('admin-stat-ingredients');
    const adminLowStockStat = document.getElementById('admin-stat-low-stock');
    if (!potionList || !ingredientList) return;

    const potions = sortEntriesByName(Object.entries(state.potions));
    const usedIngredientIds = new Set();
    Object.values(state.potions).forEach((potion) => {
        getPotionRecipes(potion).forEach((recipe) => {
            Object.entries(recipe || {}).forEach(([ingredientId, quantity]) => {
                if (Number.isSafeInteger(quantity) && quantity > 0) usedIngredientIds.add(ingredientId);
            });
        });
    });
    const ingredients = Object.entries(state.ingredients).sort((left, right) => {
        const [leftId, leftIngredient] = left;
        const [rightId, rightIngredient] = right;
        const leftUnused = !usedIngredientIds.has(leftId);
        const rightUnused = !usedIngredientIds.has(rightId);
        if (leftUnused !== rightUnused) return leftUnused ? 1 : -1;

        const leftLowStock = (Number.isSafeInteger(leftIngredient.stock) ? leftIngredient.stock : 0) <
            (Number.isSafeInteger(leftIngredient.restockThreshold) ? leftIngredient.restockThreshold : 0);
        const rightLowStock = (Number.isSafeInteger(rightIngredient.stock) ? rightIngredient.stock : 0) <
            (Number.isSafeInteger(rightIngredient.restockThreshold) ? rightIngredient.restockThreshold : 0);
        if (leftLowStock !== rightLowStock) return leftLowStock ? -1 : 1;

        return String(leftIngredient.name || '').localeCompare(String(rightIngredient.name || ''), undefined, { sensitivity: 'base' });
    });
    const filteredIngredients = ingredients.filter(([, ingredient]) => (
        !state.adminIngredientSearchQuery ||
        String(ingredient.name || '').toLowerCase().includes(state.adminIngredientSearchQuery)
    ));
    if (potionCount) {
        potionCount.innerText = state.potionsLoadError ? 'Unavailable' : state.potionsLoaded ? `${potions.length} items` : 'Loading...';
    }
    if (ingredientCount) {
        ingredientCount.innerText = state.ingredientsLoadError ? 'Unavailable' : state.ingredientsLoaded ? `${ingredients.length} items` : 'Loading...';
    }
    if (adminPotionStat) {
        adminPotionStat.innerText = state.potionsLoaded ? potions.length : '…';
    }
    if (adminIngredientStat) {
        adminIngredientStat.innerText = state.ingredientsLoaded ? ingredients.length : '…';
    }
    if (adminLowStockStat) {
        adminLowStockStat.innerText = state.ingredientsLoaded
            ? ingredients.filter(([, ingredient]) => (
                Number.isSafeInteger(ingredient.stock) &&
                Number.isSafeInteger(ingredient.restockThreshold) &&
                ingredient.stock < ingredient.restockThreshold
            )).length
            : '…';
    }

    const potionStatus = getDataStatusMessage('potions', state.potionsLoaded, state.potionsLoadError);
    potionList.innerHTML = potionStatus || (potions.length ? potions.map(([id, potion]) => {
        const recipes = getPotionRecipes(potion);
        const costs = recipes.map((recipe) => (
            calculateRecipeCost(recipe, state.ingredients, state.potions)
        ));
        const maximumCost = costs.length && costs.every((cost) => cost !== null)
            ? Math.max(...costs)
            : null;
        const profit = maximumCost === null || !Number.isFinite(potion.salePrice)
            ? null
            : potion.salePrice - maximumCost;
        return `
        <div class="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center">
            <div class="min-w-0 flex-1">
                <p class="font-semibold text-sm">${escapeHTML(potion.name)}</p>
                <p class="mt-1 text-xs text-zinc-500">${escapeHTML(potion.category || 'General')} · ${potion.salePrice || 0}g sale · ${recipes.length} ${recipes.length === 1 ? 'recipe' : 'recipes'}${potion.usableAsIngredient ? ' · Available as an ingredient' : ''}${potion.hidden ? ' · Hidden from The Shop' : ''}${potion.hideRecipe ? ' · Recipe hidden in Codex' : ''}${potion.hideFromCodex ? ' · Hidden from Codex' : ''}</p>
                <p class="mt-2 text-xs ${profit !== null && profit < 0 ? 'text-red-300' : 'text-emerald-300'}">
                    Max recipe cost: ${maximumCost === null ? 'Unknown' : formatGold(maximumCost)}
                    <span class="px-1 text-zinc-700">/</span>
                    Worst-case margin: ${profit === null || !Number.isFinite(profit) ? 'Unknown' : formatGold(profit)}
                </p>
            </div>
            <button type="button" data-action="edit-potion" data-id="${escapeHTML(id)}" aria-label="Edit ${escapeHTML(potion.name)}" title="Edit potion" class="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:border-purple-700 hover:text-white">Edit</button>
        </div>
    `;
    }).join('') : '<p class="text-zinc-500 text-sm">No potions in the cellar.</p>');

    const ingredientStatus = getDataStatusMessage('ingredients', state.ingredientsLoaded, state.ingredientsLoadError);
    ingredientList.innerHTML = ingredientStatus || (filteredIngredients.length ? filteredIngredients.map(([id, ingredient]) => {
        const stock = Number.isSafeInteger(ingredient.stock) ? ingredient.stock : 0;
        const threshold = Number.isSafeInteger(ingredient.restockThreshold) ? ingredient.restockThreshold : 0;
        const lowStock = stock < threshold;
        return `
        <div class="flex flex-col gap-3 rounded-lg border ${lowStock ? 'border-amber-800' : 'border-zinc-800'} bg-zinc-950 p-3 sm:flex-row sm:items-center">
            <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                    <p class="font-semibold text-sm truncate">${escapeHTML(ingredient.name)}</p>
                    ${lowStock ? '<span class="shrink-0 rounded bg-amber-950 px-2 py-0.5 text-xs font-semibold text-amber-300">Low stock</span>' : ''}
                    ${ingredient.alwaysBuying === true ? '<span class="shrink-0 rounded bg-purple-950 px-2 py-0.5 text-xs font-semibold text-purple-300">Always buying</span>' : ''}
                </div>
                <p class="text-xs text-zinc-500">${stock} units · ${renderIngredientPrice(ingredient.price, 'text-xs text-zinc-500')} · Threshold: ${threshold}</p>
            </div>
            <div class="flex items-center gap-2">
                <input type="number" min="1" step="1" value="0" aria-label="Units to add to ${escapeHTML(ingredient.name)}" class="w-20 rounded border border-zinc-800 bg-zinc-900 px-2 py-2 text-sm text-center">
                <button type="button" data-action="add-ingredient-stock" data-id="${escapeHTML(id)}" class="rounded border border-green-800 bg-green-950 px-3 py-2 text-sm font-semibold text-green-300 hover:bg-green-900">Add stock</button>
                <button type="button" data-action="edit-ingredient" data-id="${escapeHTML(id)}" aria-label="Edit ${escapeHTML(ingredient.name)}" title="Edit ingredient" class="text-lg rounded p-2 hover:bg-zinc-800">⚙️</button>
            </div>
        </div>
    `;
    }).join('') : ingredients.length
        ? '<p class="text-zinc-500 text-sm">No ingredients match your search.</p>'
        : '<p class="text-zinc-500 text-sm">No ingredients in the cellar.</p>');
}

export function renderRecipeIngredients() {
    const placeholder = state.ingredientsLoadError
        ? 'Could not load ingredients'
        : state.ingredientsLoaded ? 'Choose an ingredient...' : 'Loading ingredients...';
    document.querySelectorAll('.recipe-ingredients-list').forEach((list) => {
        const selectedPotionIds = new Set(
            [...list.querySelectorAll('.recipe-ingredient-select')]
                .map((select) => getReferencedPotionId(select.value))
                .filter(Boolean)
        );
        const editingPotionId = list.id === 'edit-pot-recipe-ingredients'
            ? document.getElementById('edit-pot-id')?.value
            : '';
        const options = [
            ...Object.entries(state.ingredients).map(([id, ingredient]) => ({
                id,
                name: String(ingredient.name || ''),
                label: String(ingredient.name || '')
            })),
            ...Object.entries(state.potions)
                .filter(([id, potion]) => (
                    (potion.usableAsIngredient === true || selectedPotionIds.has(id)) &&
                    (id !== editingPotionId || selectedPotionIds.has(id))
                ))
                .map(([id, potion]) => {
                    const ingredientId = getPotionIngredientId(id);
                    const cost = calculatePotionCost(id, state.ingredients, state.potions);
                    return {
                        id: ingredientId,
                        name: String(potion.name || ''),
                        label: `${potion.name || 'Unnamed potion'} · crafted · ${cost === null ? 'cost unknown' : `${formatGold(cost)} max`}`
                    };
                })
        ].sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));

        list.querySelectorAll('[data-recipe-group]').forEach((group) => {
            const selects = [...group.querySelectorAll('.recipe-ingredient-select')];
            const selectedIds = selects.map((select) => select.value).filter(Boolean);
            selects.forEach((select, index) => {
                const selectedId = select.value;
                const usedByOtherRow = new Set(selectedIds.filter((id, selectedIndex) => selectedIndex !== index));
                select.disabled = !state.ingredientsLoaded || Boolean(state.ingredientsLoadError);
                select.innerHTML = `<option value="">${placeholder}</option>` +
                    options.map(({ id, label }) => `<option value="${escapeHTML(id)}" ${usedByOtherRow.has(id) ? 'disabled' : ''}>${escapeHTML(label)}${usedByOtherRow.has(id) ? ' (already added)' : ''}</option>`)
                        .join('');
                if (options.some((option) => option.id === selectedId)) select.value = selectedId;
            });
        });
        updateRecipeEstimates(list);
    });
}

function addRecipeGroup(listId, recipe = {}) {
    const recipeList = document.getElementById(listId);
    if (!recipeList) return;

    const group = document.createElement('section');
    group.dataset.recipeGroup = 'true';
    group.className = 'rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 sm:p-4';
    group.innerHTML = `
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
                <h4 data-recipe-title class="text-sm font-semibold text-zinc-100"></h4>
                <p data-recipe-cost class="mt-1 text-xs text-zinc-400">Estimated max cost: Unknown</p>
            </div>
            <div class="flex items-center gap-2">
                <button type="button" data-action="add-recipe-ingredient" class="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-purple-700 hover:text-white">+ Ingredient</button>
                <button type="button" data-action="remove-recipe-option" aria-label="Remove alternate recipe" class="hidden rounded-lg border border-red-900/70 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-950">Remove recipe</button>
            </div>
        </div>
        <div data-recipe-rows class="space-y-2"></div>
    `;
    recipeList.appendChild(group);
    Object.entries(recipe || {}).forEach(([ingredientId, quantity]) => {
        addRecipeIngredientRow(group, ingredientId, quantity);
    });
    updateRecipeGroupTitles(recipeList);
    renderRecipeIngredients();
}

function updateRecipeGroupTitles(recipeList) {
    const groups = [...recipeList.querySelectorAll('[data-recipe-group]')];
    groups.forEach((group, index) => {
        group.querySelector('[data-recipe-title]').innerText = index === 0
            ? 'Recipe 1 · Primary'
            : `Recipe ${index + 1} · Alternative`;
        group.querySelector('[data-action="remove-recipe-option"]').classList.toggle('hidden', index === 0);
    });
}

function addRecipeIngredientRow(group, ingredientId = '', quantity = 1) {
    const rowId = ++recipeRowId;
    const row = document.createElement('div');
    row.dataset.recipeRow = 'true';
    row.className = 'grid grid-cols-1 gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end';
    row.innerHTML = `
        <div>
            <label for="recipe-ingredient-${rowId}" class="mb-1 block text-xs text-zinc-400">Ingredient</label>
            <select id="recipe-ingredient-${rowId}" name="recipeIngredient" required class="recipe-ingredient-select w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"></select>
        </div>
        <div>
            <label for="recipe-quantity-${rowId}" class="mb-1 block text-xs text-zinc-400">Units per potion</label>
            <input id="recipe-quantity-${rowId}" name="recipeQuantity" type="number" min="1" step="1" value="1" required class="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
        </div>
        <button type="button" data-action="remove-recipe-ingredient" aria-label="Remove ingredient from recipe" class="justify-self-end rounded-lg border border-zinc-700 px-3 py-2 text-zinc-400 hover:border-red-900 hover:text-red-300" title="Remove ingredient">Remove</button>
    `;
    group.querySelector('[data-recipe-rows]').appendChild(row);
    updateRecipeEstimates(group.closest('.recipe-ingredients-list'));
    renderRecipeIngredients();
    row.querySelector('.recipe-ingredient-select').value = ingredientId;
    row.querySelector('[name="recipeQuantity"]').value =
        Number.isSafeInteger(quantity) && quantity > 0 ? quantity : '';
    renderRecipeIngredients();
}

function updateRecipeEstimates(recipeList) {
    if (!recipeList) return;
    recipeList.querySelectorAll('[data-recipe-group]').forEach((group) => {
        const recipe = {};
        let valid = true;
        group.querySelectorAll('[data-recipe-row]').forEach((row) => {
            const id = row.querySelector('.recipe-ingredient-select').value;
            const quantity = Number(row.querySelector('[name="recipeQuantity"]').value);
            if (!id || !Number.isSafeInteger(quantity) || quantity < 1 || Object.prototype.hasOwnProperty.call(recipe, id)) {
                valid = false;
                return;
            }
            recipe[id] = quantity;
        });
        const cost = valid ? calculateRecipeCost(recipe, state.ingredients, state.potions) : null;
        const costLabel = group.querySelector('[data-recipe-cost]');
        if (costLabel) {
            costLabel.innerText = `Estimated max cost: ${cost === null ? 'Unknown' : formatGold(cost)} per potion`;
            costLabel.classList.toggle('text-amber-300', cost === null);
            costLabel.classList.toggle('text-emerald-300', cost !== null);
        }
    });
}

function showIngredientDetails(ingredientId) {
    const componentPotionId = getReferencedPotionId(ingredientId);
    const ingredient = componentPotionId
        ? state.potions[componentPotionId]
        : state.ingredients[ingredientId];
    if (!ingredient) return;

    const title = document.getElementById('ingredient-detail-title');
    const description = document.getElementById('ingredient-detail-description');
    const list = document.getElementById('ingredient-potion-list');
    if (!title || !description || !list) return;

    title.innerText = ingredient.name;
    description.innerText = componentPotionId
        ? ingredient.description || 'Crafted from its recipe using the listed base ingredients.'
        : getIngredientDescription(ingredient) || 'No description has been recorded yet.';
    const matches = Object.entries(state.potions).flatMap(([, potion]) => {
        if (potion.hideFromCodex || potion.hideRecipe) return [];
        return getPotionRecipes(potion).flatMap((recipe, recipeIndex) => {
            const quantity = recipe?.[ingredientId];
            return Number.isSafeInteger(quantity) && quantity > 0
                ? [{ potion, recipeIndex, quantity }]
                : [];
        });
    });

    list.innerHTML = matches.length ? matches.map(({ potion, recipeIndex, quantity }) => `
            <div class="bg-zinc-950 border border-zinc-800 rounded-lg p-3 flex items-center justify-between gap-4">
                <div>
                    <p class="font-semibold">${escapeHTML(potion.name)}</p>
                    <p class="text-xs text-zinc-500">${escapeHTML(potion.category || 'General')} · Recipe ${recipeIndex + 1} · ${quantity} ${componentPotionId ? 'crafted units' : 'units'} per potion</p>
                </div>
            </div>
        `).join('') : '<p class="text-sm text-zinc-400">No listed potions currently use this ingredient.</p>';

    openModal('modal-ingredient-details');
}

function showPotionDetails(potionId) {
    const potion = state.potions[potionId];
    if (!potion || potion.hideFromCodex) return;

    const title = document.getElementById('potion-detail-title');
    const description = document.getElementById('potion-detail-description');
    const ingredientsList = document.getElementById('potion-detail-ingredients');
    if (!title || !description || !ingredientsList) return;

    title.innerText = potion.name;
    description.innerText = potion.description || 'No description provided.';

    if (potion.hideRecipe) {
        ingredientsList.innerHTML = '<p class="text-sm text-zinc-400">Recipe kept secret.</p>';
    } else {
        const recipes = getPotionRecipes(potion);
        ingredientsList.innerHTML = recipes.length
            ? recipes.map((recipe, recipeIndex) => `
                <section class="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                    <h3 class="mb-2 text-sm font-semibold text-zinc-200">${recipes.length > 1 ? `Recipe ${recipeIndex + 1}` : 'Ingredients'}</h3>
                    <ul class="grid gap-2">${Object.entries(recipe || {}).map(([ingredientId, quantity]) => `
                <li class="flex justify-between gap-3 rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">
                    <span>${escapeHTML(getRecipeIngredientName(ingredientId))}</span>
                    <span class="text-zinc-400">${escapeHTML(quantity)} units</span>
                </li>
            `).join('') || '<li class="text-sm text-zinc-400">No ingredients listed.</li>'}</ul>
                </section>
            `).join('')
            : '<p class="text-sm text-zinc-400">No ingredients listed.</p>';
    }

    openModal('modal-potion-details');
}

function collectRecipes(listId) {
    const groups = [...document.querySelectorAll(`#${listId} [data-recipe-group]`)];
    const recipes = [];
    for (const [recipeIndex, group] of groups.entries()) {
        const recipe = {};
        for (const row of group.querySelectorAll('[data-recipe-row]')) {
            const ingredientId = row.querySelector('.recipe-ingredient-select').value;
            const quantity = Number(row.querySelector('[name="recipeQuantity"]').value);
            if (!ingredientId || !Number.isSafeInteger(quantity) || quantity < 1) {
                showToast('Choose an ingredient and enter a whole-number recipe amount.', 'error');
                return null;
            }
            if (Object.prototype.hasOwnProperty.call(recipe, ingredientId)) {
                showToast('Each ingredient can only be added once to a recipe.', 'error');
                return null;
            }
            recipe[ingredientId] = quantity;
        }
        if (recipeIndex > 0 && Object.keys(recipe).length === 0) {
            showToast(`Recipe ${recipeIndex + 1} needs at least one ingredient.`, 'error');
            return null;
        }
        recipes.push(recipe);
    }
    return recipes;
}

function renderRecipeGroups(listId, recipes = [{}]) {
    const recipeList = document.getElementById(listId);
    if (!recipeList) return;
    recipeList.innerHTML = '';
    (recipes.length ? recipes : [{}]).forEach((recipe) => addRecipeGroup(listId, recipe));
}

function openPotionEditor(id) {
    const potion = state.potions[id];
    if (!potion) return;

    document.getElementById('edit-pot-id').value = id;
    document.getElementById('edit-pot-name').value = potion.name || '';
    document.getElementById('edit-pot-cat').value = potion.category || '';
    document.getElementById('edit-pot-description').value = potion.description || '';
    document.getElementById('edit-pot-price').value = potion.salePrice ?? 0;
    document.getElementById('edit-pot-hidden').checked = Boolean(potion.hidden);
    document.getElementById('edit-pot-hide-recipe').checked = Boolean(potion.hideRecipe);
    document.getElementById('edit-pot-hide-codex').checked = Boolean(potion.hideFromCodex);
    document.getElementById('edit-pot-usable-as-ingredient').checked = potion.usableAsIngredient === true;
    renderRecipeGroups('edit-pot-recipe-ingredients', getPotionRecipes(potion));
    openModal('modal-edit-potion');
}

function openAddPotionEditor() {
    const recipeList = document.getElementById('recipe-ingredients');
    if (recipeList && !recipeList.querySelector('[data-recipe-group]')) {
        renderRecipeGroups('recipe-ingredients');
    }
    openModal('modal-add-potion');
}

function openIngredientEditor(id) {
    const ingredient = state.ingredients[id];
    if (!ingredient) return;

    document.getElementById('edit-ing-id').value = id;
    document.getElementById('edit-ing-name').value = ingredient.name || '';
    document.getElementById('edit-ing-description').value = getIngredientDescription(ingredient);
    document.getElementById('edit-ing-price').value = ingredient.price ?? 0;
    document.getElementById('edit-ing-stock').value = Number.isSafeInteger(ingredient.stock) ? ingredient.stock : 0;
    document.getElementById('edit-ing-threshold').value = Number.isSafeInteger(ingredient.restockThreshold) ? ingredient.restockThreshold : 0;
    document.getElementById('edit-ing-always-buying').checked = ingredient.alwaysBuying === true;
    openModal('modal-edit-ingredient');
}

function requestDelete(type, id) {
    const item = type === 'potion' ? state.potions[id] : state.ingredients[id];
    if (!item) return;

    pendingDelete = { type, id };
    document.getElementById('confirm-delete-title').innerText = `Delete ${type}?`;
    document.getElementById('confirm-delete-message').innerText = type === 'ingredient'
        ? `Delete "${item.name}"? It will also be removed from all potion recipes. This cannot be undone.`
        : `Delete "${item.name}"? This cannot be undone.`;
    openModal('modal-confirm-delete');
}

async function confirmDelete() {
    if (!pendingDelete) return;

    const deletion = pendingDelete;
    try {
        if (deletion.type === 'potion') {
            await deletePotion(deletion.id, state.potions);
            closeModal('modal-edit-potion');
            showToast('Potion deleted.');
        } else {
            await deleteIngredient(deletion.id, state.potions);
            closeModal('modal-edit-ingredient');
            showToast('Ingredient deleted.');
        }
        pendingDelete = null;
        closeModal('modal-confirm-delete');
    } catch (err) {
        showToast(`Could not delete ${deletion.type}: ${err.message}`, 'error');
    }
}

export function renderBatchSelect() {
    const select = document.getElementById('batch-potion-select');
    if (!select) return;

    const selectedPotionId = select.value;
    const placeholder = state.potionsLoadError
        ? 'Could not load potions'
        : state.potionsLoaded ? 'Select Potion...' : 'Loading potions...';
    select.disabled = !state.potionsLoaded || Boolean(state.potionsLoadError);
    select.innerHTML = `<option value="">${placeholder}</option>` +
        sortEntriesByName(Object.entries(state.potions))
            .map(([id, p]) => `<option value="${escapeHTML(id)}">${escapeHTML(p.name)}</option>`)
            .join('');
    if (state.potions[selectedPotionId]) select.value = selectedPotionId;
    renderBatchRecipeSelect();
}

function renderBatchRecipeSelect() {
    const potionSelect = document.getElementById('batch-potion-select');
    const recipeSelect = document.getElementById('batch-recipe-select');
    if (!potionSelect || !recipeSelect) return;

    const selectedRecipeIndex = Number(recipeSelect.value);
    const potion = state.potions[potionSelect.value];
    if (!potion) {
        recipeSelect.innerHTML = '<option value="">Choose a potion first</option>';
        recipeSelect.disabled = true;
        return;
    }

    const recipes = getPotionRecipes(potion);
    recipeSelect.innerHTML = recipes.map((recipe, index) => {
        const cost = calculateRecipeCost(recipe, state.ingredients, state.potions);
        const costText = cost === null ? 'cost unknown' : `${formatGold(cost)} max`;
        return `<option value="${index}">Recipe ${index + 1} · ${costText}</option>`;
    }).join('');
    if (recipes[selectedRecipeIndex]) recipeSelect.value = String(selectedRecipeIndex);
    recipeSelect.disabled = isBatchBrewing || recipes.length === 0;
}

export function renderBatchQueue() {
    const queueDiv = document.getElementById('batch-queue');
    const resultsDiv = document.getElementById('batch-results');
    const brewButton = document.getElementById('btn-brew-batch');
    const batchInputs = [
        document.getElementById('batch-potion-select'),
        document.getElementById('batch-recipe-select'),
        document.getElementById('batch-qty'),
        document.getElementById('btn-add-batch')
    ];
    if (!queueDiv || !resultsDiv || !brewButton) return;

    renderBatchRecipeSelect();
    batchInputs.forEach((input) => {
        if (input) input.disabled = isBatchBrewing;
    });

    if (state.batchQueue.length === 0) {
        queueDiv.innerHTML = '';
        resultsDiv.innerText = 'Add potions to calculate ingredient cost, profit, and availability.';
        brewButton.disabled = true;
        return;
    }

    const requiredIngredients = new Map();
    const summaryLines = [];
    let totalCost = 0;
    let totalSale = 0;
    let costKnown = true;
    let saleKnown = true;
    let recipesValid = true;

    queueDiv.innerHTML = state.batchQueue.map((item, index) => {
        const p = state.potions[item.id];
        if (!p) {
            recipesValid = false;
            costKnown = false;
            saleKnown = false;
            summaryLines.push(`• Unknown potion (${item.id})`);
            return '';
        }
        const recipeIndex = item.recipeIndex || 0;
        const recipes = getPotionRecipes(p);
        const recipe = recipes[recipeIndex] || {};
        const recipeEntries = Object.entries(recipe);
        const lineSale = Number.isFinite(p.salePrice) ? p.salePrice * item.qty : 0;
        if (Number.isFinite(p.salePrice) && Number.isFinite(lineSale)) totalSale += lineSale;
        else saleKnown = false;

        if (!Number.isSafeInteger(item.qty) || item.qty < 1 || recipeEntries.length === 0) {
            recipesValid = false;
            costKnown = false;
            summaryLines.push(`• ${item.qty}x ${p.name}: recipe missing or invalid`);
        } else {
            try {
                const lineRequirements = expandRecipeRequirements(
                    recipe,
                    state.ingredients,
                    state.potions,
                    item.qty
                );
                lineRequirements.forEach((required, ingredientId) => {
                    if (!state.ingredients[ingredientId]) recipesValid = false;
                    const combined = (requiredIngredients.get(ingredientId) || 0) + required;
                    if (!Number.isSafeInteger(combined)) {
                        recipesValid = false;
                        return;
                    }
                    requiredIngredients.set(ingredientId, combined);
                });

                const unitCost = calculateRecipeCost(recipe, state.ingredients, state.potions);
                const lineCost = unitCost === null ? null : unitCost * item.qty;
                const lineCostKnown = lineCost !== null && Number.isFinite(lineCost);
                if (lineCostKnown && Number.isFinite(totalCost + lineCost)) totalCost += lineCost;
                else costKnown = false;
                const lineProfit = lineCostKnown && Number.isFinite(p.salePrice)
                    ? `profit ${formatGold(lineSale - lineCost)}`
                    : 'profit unknown';
                summaryLines.push(`• ${item.qty}x ${p.name}: cost ${lineCostKnown ? formatGold(lineCost) : 'unknown'}, sale ${Number.isFinite(p.salePrice) ? formatGold(lineSale) : 'unknown'}, ${lineProfit}`);
            } catch (error) {
                const messages = {
                    INVALID_BATCH_QUANTITY: 'batch quantity is too large',
                    INVALID_RECIPE: 'recipe is invalid',
                    MISSING_RECIPE: 'component recipe is missing',
                    POTION_NOT_FOUND: 'component potion is missing',
                    POTION_RECIPE_CYCLE: 'component recipes contain a cycle'
                };
                const message = messages[error.message];
                if (!message) throw error;
                recipesValid = false;
                costKnown = false;
                summaryLines.push(`• ${item.qty}x ${p.name}: ${message}`);
            }
        }

        return `
            <span class="inline-flex items-center gap-2 bg-zinc-900 border border-zinc-700 px-2.5 py-1 rounded text-xs">
                <span>${item.qty}x ${escapeHTML(p.name)} · Recipe ${recipeIndex + 1}</span>
                <button type="button" data-action="remove-batch" data-index="${index}" ${isBatchBrewing ? 'disabled' : ''} class="text-zinc-400 hover:text-red-400 disabled:opacity-50">✕</button>
            </span>
        `;
    }).join('');

    const shortages = [];
    for (const [ingredientId, required] of requiredIngredients) {
        const ingredient = state.ingredients[ingredientId];
        if (!ingredient || !Number.isSafeInteger(ingredient.stock) || ingredient.stock < required) {
            shortages.push(`${ingredient?.name || 'Unknown ingredient'} (${ingredient?.stock || 0}/${required})`);
        }
    }

    const availability = !recipesValid
        ? 'Recipe needs attention before brewing.'
        : shortages.length
            ? `Not enough ingredients: ${shortages.join(', ')}`
            : 'All required ingredients are available.';
    const profit = costKnown && saleKnown ? formatGold(totalSale - totalCost) : 'Unknown';
    resultsDiv.innerText = `${summaryLines.join('\n')}\n\nIngredient cost: ${costKnown ? formatGold(totalCost) : 'Unknown'}\nSale value: ${saleKnown ? formatGold(totalSale) : 'Unknown'}\nEstimated profit: ${profit}\n${availability}`;
    brewButton.disabled = isBatchBrewing || !recipesValid || shortages.length > 0;
}

function formatGold(amount) {
    return Number.isFinite(amount) ? `${Number(amount.toFixed(2))}g` : 'Unknown';
}

// ==========================================
// EVENT BINDINGS
// ==========================================
export function initUI() {
    const tabStore = document.getElementById('tab-store');
    const tabCodex = document.getElementById('tab-codex');
    const viewStore = document.getElementById('view-store');
    const viewCodex = document.getElementById('view-codex');
    const storeTabPotions = document.getElementById('store-tab-potions');
    const storeTabIngredients = document.getElementById('store-tab-ingredients');
    const storePanelPotions = document.getElementById('store-panel-potions');
    const storePanelIngredients = document.getElementById('store-panel-ingredients');
    const codexTabIngredients = document.getElementById('codex-tab-ingredients');
    const codexTabPotions = document.getElementById('codex-tab-potions');
    const codexPanelIngredients = document.getElementById('codex-panel-ingredients');
    const codexPanelPotions = document.getElementById('codex-panel-potions');

    tabStore.addEventListener('click', () => activateTab(tabStore, tabCodex, viewStore, viewCodex));
    tabCodex.addEventListener('click', () => activateTab(tabCodex, tabStore, viewCodex, viewStore));
    storeTabPotions.addEventListener('click', () => activatePanelTab(
        storeTabPotions,
        storeTabIngredients,
        storePanelPotions,
        storePanelIngredients
    ));
    storeTabIngredients.addEventListener('click', () => activatePanelTab(
        storeTabIngredients,
        storeTabPotions,
        storePanelIngredients,
        storePanelPotions
    ));
    codexTabIngredients.addEventListener('click', () => activatePanelTab(
        codexTabIngredients,
        codexTabPotions,
        codexPanelIngredients,
        codexPanelPotions
    ));
    codexTabPotions.addEventListener('click', () => activatePanelTab(
        codexTabPotions,
        codexTabIngredients,
        codexPanelPotions,
        codexPanelIngredients
    ));

    // Modal triggers & close buttons
    document.querySelectorAll('.close-modal').forEach((btn) => {
        btn.addEventListener('click', (e) => e.target.closest('dialog')?.close());
    });
    document.getElementById('modal-confirm-delete')?.addEventListener('close', () => {
        pendingDelete = null;
    });
    document.getElementById('modal-confirm-order')?.addEventListener('close', () => {
        if (!pendingOrder?.sending) pendingOrder = null;
    });
    document.getElementById('modal-confirm-order')?.addEventListener('cancel', (e) => {
        if (pendingOrder?.sending) e.preventDefault();
    });
    document.getElementById('btn-cancel-order')?.addEventListener('click', () => {
        closeModal('modal-confirm-order');
    });
    document.getElementById('btn-copy-order-id')?.addEventListener('click', async () => {
        const orderId = document.getElementById('confirm-order-id')?.innerText || '';
        if (!orderId) return;
        try {
            await navigator.clipboard.writeText(orderId);
            showToast('Order ID copied.', 'success');
        } catch {
            const range = document.createRange();
            range.selectNodeContents(document.getElementById('confirm-order-id'));
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
            showToast('Order ID selected. Copy it manually.', 'success');
        }
    });
    document.getElementById('btn-confirm-order')?.addEventListener('click', async (e) => {
        if (!pendingOrder) return;
        if (pendingOrder.sent) {
            closeModal('modal-confirm-order');
            return;
        }

        const order = pendingOrder;
        order.sending = true;
        const button = e.currentTarget;
        const cancelButton = document.getElementById('btn-cancel-order');
        button.disabled = true;
        button.classList.add('opacity-50', 'cursor-not-allowed');
        if (cancelButton) {
            cancelButton.disabled = true;
            cancelButton.classList.add('opacity-50', 'cursor-not-allowed');
        }
        try {
            await dispatchOrder(order);
            order.sending = false;
            order.sent = true;
            showToast(`Order sent. Remember to send ${order.orderId} to Silas Montclair in game.`, 'success');

            document.getElementById('confirm-order-title').innerText = 'Order dispatched';
            document.getElementById('confirm-order-details').innerHTML =
                `<p><strong>Discord delivery:</strong> Successful</p>` +
                `<p>Keep the order ID below for your in-game message.</p>`;
            document.getElementById('confirm-order-warning').innerHTML =
                `Send <strong>${escapeHTML(order.orderId)}</strong> to <strong>Silas Montclair</strong> in game. Without this message, the order may be invalid.`;
            cancelButton?.classList.add('hidden');
            button.innerText = 'Done';
            button.disabled = false;
            button.classList.remove('opacity-50', 'cursor-not-allowed');

            clearSatchel();
            renderSatchel();
            closeModal('modal-satchel');
            document.getElementById('order-form')?.reset();
        } catch (err) {
            order.sending = false;
            order.sent = true;
            button.disabled = false;
            button.classList.remove('opacity-50', 'cursor-not-allowed');
            cancelButton?.classList.add('hidden');
            button.innerText = 'Close';
            document.getElementById('confirm-order-title').innerText = 'Delivery could not be confirmed';
            document.getElementById('confirm-order-details').innerHTML =
                `<p><strong>Do not resubmit this order.</strong></p>` +
                `<p>The webhook response was unavailable or failed.</p>`;
            document.getElementById('confirm-order-warning').innerHTML =
                `Check Discord before contacting <strong>Silas Montclair</strong>. Keep order ID <strong>${escapeHTML(order.orderId)}</strong>.`;
            if (err.message === 'WEBHOOK_UNCONFIGURED') {
                showToast('Discord webhook is not configured. Please try again later.', 'error');
            } else if (err.message.startsWith('HTTP_')) {
                showToast(`Error dispatching: ${err.message.replace('HTTP_', '')}`, 'error');
            } else {
                showToast('Network error. The order was not sent.', 'error');
            }
        }
    });

    document.getElementById('price-list')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action="show-ingredient-details"]');
        if (btn) showIngredientDetails(btn.dataset.id);
    });

    document.getElementById('codex-potion-list')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action="show-potion-details"]');
        if (btn) showPotionDetails(btn.dataset.id);
    });

    document.getElementById('store-ingredient-list')?.addEventListener('click', (e) => {
        const button = e.target.closest('[data-action="add-weighing-scale"]');
        if (!button) return;

        const ingredient = state.ingredients[button.dataset.id];
        if (!ingredient) {
            showToast('This ingredient is no longer available.', 'error');
            return;
        }

        try {
            addWeighingScaleItem(button.dataset.id);
        } catch (err) {
            showToast(`Could not add to Weighing Scale: ${err.message}`, 'error');
            return;
        }

        renderWeighingScale();
        showToast(`${ingredient.name} added to Weighing Scale.`);
    });

    document.getElementById('btn-open-login')?.addEventListener('click', () => openModal('modal-login'));
    document.getElementById('floating-satchel')?.addEventListener('click', () => openModal('modal-satchel'));
    document.getElementById('floating-weighing-scale')?.addEventListener('click', () => {
        renderWeighingScale();
        openModal('modal-weighing-scale');
    });
    document.getElementById('btn-clear-weighing-scale')?.addEventListener('click', () => {
        clearWeighingScale();
        renderWeighingScale();
        showToast('Weighing Scale cleared.');
    });
    document.getElementById('btn-open-admin-page')?.addEventListener('click', openAdminPage);
    document.getElementById('btn-admin-back')?.addEventListener('click', () => tabStore.click());
    document.getElementById('btn-open-add-potion')?.addEventListener('click', openAddPotionEditor);
    document.getElementById('btn-open-add-ingredient')?.addEventListener('click', () => openModal('modal-add-ingredient'));
    document.querySelectorAll('.recipe-ingredients-list').forEach((list) => list.addEventListener('click', (e) => {
        const button = e.target.closest('[data-action]');
        if (!button) return;
        if (button.dataset.action === 'add-recipe-ingredient') {
            addRecipeIngredientRow(button.closest('[data-recipe-group]'));
        } else if (button.dataset.action === 'remove-recipe-ingredient') {
            button.closest('[data-recipe-row]')?.remove();
            renderRecipeIngredients();
        } else if (button.dataset.action === 'remove-recipe-option') {
            button.closest('[data-recipe-group]')?.remove();
            updateRecipeGroupTitles(list);
            renderRecipeIngredients();
        }
    }));
    document.querySelectorAll('.recipe-ingredients-list').forEach((list) => {
        list.addEventListener('change', (e) => {
            if (e.target.matches('.recipe-ingredient-select')) renderRecipeIngredients();
        });
        list.addEventListener('input', (e) => {
            if (e.target.matches('[name="recipeQuantity"]')) updateRecipeEstimates(list);
        });
    });
    document.querySelectorAll('[data-action="add-recipe-option"]').forEach((button) => {
        button.addEventListener('click', () => addRecipeGroup(button.dataset.listId));
    });

    document.getElementById('potion-inventory')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action="edit-potion"]');
        if (btn) openPotionEditor(btn.dataset.id);
    });

    document.getElementById('ingredient-inventory')?.addEventListener('click', async (e) => {
        const addStockButton = e.target.closest('[data-action="add-ingredient-stock"]');
        if (addStockButton) {
            const input = addStockButton.parentElement.querySelector('input[type="number"]');
            const quantity = Number(input.value);
            if (!Number.isSafeInteger(quantity) || quantity < 1) {
                showToast('Enter a whole quantity of at least 1.', 'error');
                return;
            }

            addStockButton.disabled = true;
            try {
                await increaseIngredientStock(addStockButton.dataset.id, quantity);
                showToast(`Added ${quantity} units to stock.`);
            } catch (err) {
                const message = err.message === 'STOCK_UPDATE_ABORTED'
                    ? 'The stock could not be updated. Check the ingredient and try again.'
                    : err.message;
                showToast(`Could not increase stock: ${message}`, 'error');
            } finally {
                addStockButton.disabled = false;
            }
            return;
        }

        const editButton = e.target.closest('[data-action="edit-ingredient"]');
        if (editButton) openIngredientEditor(editButton.dataset.id);
    });
    document.getElementById('btn-delete-potion')?.addEventListener('click', () => {
        requestDelete('potion', document.getElementById('edit-pot-id').value);
    });
    document.getElementById('btn-delete-ingredient')?.addEventListener('click', () => {
        requestDelete('ingredient', document.getElementById('edit-ing-id').value);
    });
    document.getElementById('btn-cancel-delete')?.addEventListener('click', () => {
        closeModal('modal-confirm-delete');
    });
    document.getElementById('btn-confirm-delete')?.addEventListener('click', confirmDelete);

    // Authentication
    document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('auth-email').value;
        const pass = document.getElementById('auth-password').value;
        try {
            await loginUser(email, pass);
            showToast('Access granted to Cellar.', 'success');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    document.getElementById('btn-signout')?.addEventListener('click', () => {
        logoutUser();
        showToast('Signed out successfully.', 'success');
    });

    // Store search & delegated category/satchel clicks
    document.getElementById('store-search')?.addEventListener('input', (e) => {
        setSearchQuery(e.target.value);
        renderStore();
    });

    document.getElementById('codex-search')?.addEventListener('input', (e) => {
        setCodexSearchQuery(e.target.value);
        renderCodexPotions();
    });

    document.getElementById('codex-ingredient-search')?.addEventListener('input', (e) => {
        setCodexIngredientSearchQuery(e.target.value);
        renderPriceList();
    });

    document.getElementById('admin-ingredient-search')?.addEventListener('input', (e) => {
        setAdminIngredientSearchQuery(e.target.value);
        renderInventory();
    });

    document.getElementById('category-filters')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.cat-filter');
        if (!btn) return;
        setCategory(btn.dataset.cat);
        renderStore();
    });

    document.getElementById('codex-category-filters')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.codex-cat-filter');
        if (!btn) return;
        setCodexCategory(btn.dataset.cat);
        renderCodexPotions();
    });

    document.getElementById('catalog-grid')?.addEventListener('click', (e) => {
        const quantityButton = e.target.closest('[data-action="adjust-store-quantity"]');
        if (quantityButton) {
            adjustQuantityInput(quantityButton);
            return;
        }

        const btn = e.target.closest('[data-action="add-satchel"]');
        if (!btn) return;
        const quantity = Number(btn.parentElement.querySelector('input[type="number"]').value);
        if (!Number.isSafeInteger(quantity) || quantity < 1) {
            showToast('Enter a whole quantity of at least 1.', 'error');
            return;
        }
        try {
            addSatchelItem(btn.dataset.id, quantity);
        } catch (err) {
            showToast(`Could not add to satchel: ${err.message}`, 'error');
            return;
        }
        renderSatchel();
        showToast(`Added ${quantity} to satchel.`);
    });

    document.getElementById('satchel-items')?.addEventListener('click', (e) => {
        const quantityButton = e.target.closest('[data-action="adjust-satchel-quantity"]');
        if (quantityButton) {
            const index = Number(quantityButton.dataset.index);
            const item = state.satchel[index];
            const input = quantityButton.parentElement.querySelector('input[type="number"]');
            if (!item || !input) return;

            const inputQuantity = Number(input.value);
            const currentQuantity = Number.isSafeInteger(inputQuantity) && inputQuantity >= 1
                ? inputQuantity
                : item.qty;
            const updatedQuantity = Math.max(1, currentQuantity + Number(quantityButton.dataset.delta));
            if (!Number.isSafeInteger(updatedQuantity)) {
                showToast('Quantity is too large.', 'error');
                return;
            }
            input.value = updatedQuantity;
            updateSatchelQuantityFromInput(input);
            renderSatchel();
            return;
        }

        const btn = e.target.closest('[data-action="remove-satchel"]');
        if (!btn) return;
        removeSatchelItem(Number(btn.dataset.index));
        renderSatchel();
    });

    document.getElementById('satchel-items')?.addEventListener('input', (e) => {
        const input = e.target.closest('[data-action="set-satchel-quantity"]');
        if (input) updateSatchelQuantityFromInput(input);
    });

    document.getElementById('satchel-items')?.addEventListener('change', (e) => {
        const input = e.target.closest('[data-action="set-satchel-quantity"]');
        if (!input || updateSatchelQuantityFromInput(input)) return;

        const item = state.satchel[Number(input.dataset.index)];
        if (item) input.value = item.qty;
        showToast('Enter a whole quantity of at least 1.', 'error');
    });

    document.getElementById('weighing-scale-items')?.addEventListener('click', (e) => {
        const quantityButton = e.target.closest('[data-action="adjust-weighing-scale-quantity"]');
        if (quantityButton) {
            const index = Number(quantityButton.dataset.index);
            const item = state.weighingScale[index];
            const input = quantityButton.parentElement.querySelector('input[type="number"]');
            if (!item || !input) return;

            const inputQuantity = Number(input.value);
            const currentQuantity = Number.isSafeInteger(inputQuantity) && inputQuantity >= 1
                ? inputQuantity
                : item.qty;
            const updatedQuantity = currentQuantity + Number(quantityButton.dataset.delta);
            if (!Number.isSafeInteger(updatedQuantity) || updatedQuantity < 1) {
                showToast('Quantity must be a whole number of at least 1.', 'error');
                return;
            }

            setWeighingScaleItemQuantity(index, updatedQuantity);
            renderWeighingScale();
            return;
        }

        const removeButton = e.target.closest('[data-action="remove-weighing-scale"]');
        if (removeButton) {
            removeWeighingScaleItem(Number(removeButton.dataset.index));
            renderWeighingScale();
        }
    });

    document.getElementById('weighing-scale-items')?.addEventListener('input', (e) => {
        const input = e.target.closest('[data-action="set-weighing-scale-quantity"]');
        if (input) updateWeighingScaleQuantityFromInput(input);
    });

    document.getElementById('weighing-scale-items')?.addEventListener('change', (e) => {
        const input = e.target.closest('[data-action="set-weighing-scale-quantity"]');
        if (!input || updateWeighingScaleQuantityFromInput(input)) return;

        renderWeighingScale();
        showToast('Enter a whole quantity of at least 1.', 'error');
    });

    // Satchel order submission
    document.getElementById('order-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.satchel.length === 0) {
            showToast('Satchel is empty.', 'error');
            return;
        }

        const name = document.getElementById('order-name').value.trim();
        if (!name) {
            showToast('Enter a character name.', 'error');
            return;
        }

        const satchel = state.satchel.map((item) => ({ ...item }));
        const orderId = generateOrderId();
        const potions = Object.fromEntries(Object.entries(state.potions).map(([id, potion]) => [
            id,
            { ...potion }
        ]));
        pendingOrder = {
            orderId,
            name,
            discord: document.getElementById('order-discord').value.trim(),
            notes: document.getElementById('order-notes').value.trim(),
            satchel,
            potions,
            sent: false,
            sending: false
        };

        const itemLines = satchel.map((item) => {
            const potion = potions[item.id];
            return `<p><strong>${item.qty}x ${escapeHTML(potion?.name || 'Unavailable item')}</strong></p>`;
        }).join('');
        document.getElementById('confirm-order-title').innerText = 'Confirm your order';
        document.getElementById('confirm-order-details').innerHTML =
            `<p><strong>Character:</strong> ${escapeHTML(name)}</p>` +
            itemLines;
        document.getElementById('confirm-order-id').innerText = orderId;
        document.getElementById('confirm-order-warning').innerHTML =
            `Copy this ID and send it to <strong>Silas Montclair</strong> in game. Orders without the matching in-game message may be invalid.`;
        const cancelButton = document.getElementById('btn-cancel-order');
        if (cancelButton) {
            cancelButton.disabled = false;
            cancelButton.classList.remove('hidden', 'opacity-50', 'cursor-not-allowed');
        }
        const confirmButton = document.getElementById('btn-confirm-order');
        if (confirmButton) {
            confirmButton.innerText = 'Confirm & Send';
            confirmButton.disabled = false;
            confirmButton.classList.remove('opacity-50', 'cursor-not-allowed');
        }
        openModal('modal-confirm-order');
    });

    // Admin batch simulator
    document.getElementById('btn-add-batch')?.addEventListener('click', () => {
        if (isBatchBrewing) return;
        const potionId = document.getElementById('batch-potion-select')?.value;
        const recipeIndex = Number(document.getElementById('batch-recipe-select')?.value);
        const qty = Number(document.getElementById('batch-qty')?.value);
        if (!potionId || !Number.isSafeInteger(recipeIndex) || recipeIndex < 0 ||
            !Number.isSafeInteger(qty) || qty < 1) return;
        addBatchItem(potionId, qty, recipeIndex);
        renderBatchQueue();
    });

    document.getElementById('batch-queue')?.addEventListener('click', (e) => {
        if (isBatchBrewing) return;
        const btn = e.target.closest('[data-action="remove-batch"]');
        if (!btn) return;
        removeBatchItem(Number(btn.dataset.index));
        renderBatchQueue();
    });
    document.getElementById('batch-potion-select')?.addEventListener('change', renderBatchRecipeSelect);
    document.getElementById('btn-brew-batch')?.addEventListener('click', async (e) => {
        const button = e.currentTarget;
        if (button.disabled || isBatchBrewing) return;
        isBatchBrewing = true;
        const batch = state.batchQueue.map(({ id, qty, recipeIndex = 0 }) => ({ id, qty, recipeIndex }));
        renderBatchQueue();

        try {
            await brewBatch(batch, state.potions, state.ingredients);
            clearBatchQueue();
            showToast('Batch brewed; ingredient stock deducted.', 'success');
        } catch (err) {
            showToast(`Could not brew batch: ${err.message}`, 'error');
        } finally {
            isBatchBrewing = false;
            renderBatchQueue();
        }
    });

    // Admin database forms
    document.getElementById('admin-add-potion')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const recipes = collectRecipes('recipe-ingredients');
        if (!recipes) return;

        try {
            await createPotion({
                name: document.getElementById('add-pot-name').value,
                category: document.getElementById('add-pot-cat').value,
                description: document.getElementById('add-pot-description').value,
                salePrice: Number(document.getElementById('add-pot-price').value),
                recipes,
                potions: state.potions,
                hidden: document.getElementById('add-pot-hidden').checked,
                hideRecipe: document.getElementById('add-pot-hide-recipe').checked,
                hideFromCodex: document.getElementById('add-pot-hide-codex').checked,
                usableAsIngredient: document.getElementById('add-pot-usable-as-ingredient').checked
            });
            showToast('Potion added.', 'success');
            e.target.reset();
            renderRecipeGroups('recipe-ingredients');
            closeModal('modal-add-potion');
        } catch (err) {
            showToast(`Could not add potion: ${err.message}`, 'error');
        }
    });

    document.getElementById('admin-add-ingredient')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            await createIngredient({
                name: document.getElementById('add-ing-name').value,
                description: document.getElementById('add-ing-description').value,
                price: Number(document.getElementById('add-ing-price').value),
                stock: Number(document.getElementById('add-ing-stock').value),
                restockThreshold: Number(document.getElementById('add-ing-threshold').value),
                alwaysBuying: document.getElementById('add-ing-always-buying').checked
            });
            showToast('Ingredient added.', 'success');
            e.target.reset();
            closeModal('modal-add-ingredient');
        } catch (err) {
            showToast(`Could not add ingredient: ${err.message}`, 'error');
        }
    });

    document.getElementById('admin-edit-potion')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const recipes = collectRecipes('edit-pot-recipe-ingredients');
        if (!recipes) return;

        try {
            await updatePotion(document.getElementById('edit-pot-id').value, {
                name: document.getElementById('edit-pot-name').value,
                category: document.getElementById('edit-pot-cat').value,
                description: document.getElementById('edit-pot-description').value,
                salePrice: Number(document.getElementById('edit-pot-price').value),
                recipes,
                potions: state.potions,
                hidden: document.getElementById('edit-pot-hidden').checked,
                hideRecipe: document.getElementById('edit-pot-hide-recipe').checked,
                hideFromCodex: document.getElementById('edit-pot-hide-codex').checked,
                usableAsIngredient: document.getElementById('edit-pot-usable-as-ingredient').checked
            });
            showToast('Potion updated.');
            closeModal('modal-edit-potion');
        } catch (err) {
            showToast(`Could not update potion: ${err.message}`, 'error');
        }
    });

    document.getElementById('admin-edit-ingredient')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            await updateIngredient(document.getElementById('edit-ing-id').value, {
                name: document.getElementById('edit-ing-name').value,
                description: document.getElementById('edit-ing-description').value,
                price: Number(document.getElementById('edit-ing-price').value),
                stock: Number(document.getElementById('edit-ing-stock').value),
                restockThreshold: Number(document.getElementById('edit-ing-threshold').value),
                alwaysBuying: document.getElementById('edit-ing-always-buying').checked
            });
            showToast('Ingredient updated.');
            closeModal('modal-edit-ingredient');
        } catch (err) {
            showToast(`Could not update ingredient: ${err.message}`, 'error');
        }
    });
}