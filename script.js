/* ==========================================================================
   Meal Finder — Application Logic
   Spoonacular API integration, search, random, detail, save, and UI state
   ========================================================================== */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
// All Spoonacular traffic goes through the same-origin Vercel proxy.

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------
const DOM = {
  searchForm:    document.getElementById('search-form'),
  searchInput:   document.getElementById('search-input'),
  randomBtn:     document.getElementById('random-btn'),
  resultHeading: document.getElementById('result-heading'),
  mealsGrid:     document.getElementById('meals'),
  statusArea:    document.getElementById('status-area'),
  savedMeals:    document.getElementById('saved-meals'),
  savedEmpty:    document.getElementById('saved-empty'),
  recipeModal:   document.getElementById('recipe-modal'),
  recipeDetail:  document.getElementById('recipe-detail'),
  modalClose:    document.getElementById('modal-close'),
  navToggle:     document.getElementById('nav-toggle'),
  mobileNav:     document.getElementById('mobile-nav'),
  categoryBtns:  document.querySelectorAll('.btn-category'),
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let isLoading = false;
let lastTriggerEl = null;    // element to restore focus after modal close
let activeCategory = null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Escape HTML to prevent XSS from API-provided strings */
function esc(str) {
  if (!str) return '';
  const el = document.createElement('span');
  el.textContent = str;
  return el.innerHTML;
}

/** Build a same-origin API URL (the server attaches the private key) */
function apiUrl(path, params = {}) {
  const url = new URL('/api/proxy', window.location.origin);
  url.searchParams.set('path', path);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return url.toString();
}

/** Fallback image when recipe image is missing */
const FALLBACK_IMG = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280" fill="none">
    <rect width="400" height="280" fill="#F0ECE5"/>
    <text x="200" y="140" text-anchor="middle" dominant-baseline="central"
      font-family="system-ui" font-size="48" fill="#D4CFC7">🍽️</text>
    <text x="200" y="180" text-anchor="middle" font-family="system-ui"
      font-size="13" fill="#B0AAA0">No image available</text>
  </svg>`
);

/** Get image URL with fallback */
function recipeImg(meal) {
  return meal.image || FALLBACK_IMG;
}

function setImageFallback(img) {
  img.addEventListener('error', () => {
    if (img.src !== FALLBACK_IMG) img.src = FALLBACK_IMG;
  }, { once: true });
}

// ---------------------------------------------------------------------------
// Saved Recipes (localStorage)
// ---------------------------------------------------------------------------
const STORAGE_KEY = 'mealfinder_saved';

function getSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function isSaved(id) {
  return !!getSaved()[id];
}

function toggleSave(meal) {
  const saved = getSaved();
  if (saved[meal.id]) {
    delete saved[meal.id];
  } else {
    saved[meal.id] = {
      id: meal.id,
      title: meal.title,
      image: meal.image || '',
      readyInMinutes: meal.readyInMinutes,
      servings: meal.servings,
      diets: meal.diets || [],
      cuisines: meal.cuisines || [],
    };
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  renderSaved();
  return !!saved[meal.id];
}

// ---------------------------------------------------------------------------
// SVG Icons (inline, no library)
// ---------------------------------------------------------------------------
const ICONS = {
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  servings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-3-3.87"/><path d="M7 21v-2a4 4 0 0 1 3-3.87"/><circle cx="12" cy="7" r="4"/></svg>`,
  bookmark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`,
  bookmarkFilled: `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`,
};

// ---------------------------------------------------------------------------
// UI: Status States
// ---------------------------------------------------------------------------
function showLoading(message = 'Searching recipes…') {
  DOM.statusArea.innerHTML = `
    <div class="status-loading" role="status">
      <div class="spinner" aria-hidden="true"></div>
      <span>${esc(message)}</span>
    </div>`;
}

function showEmpty(term) {
  DOM.statusArea.innerHTML = `
    <div class="status-empty">
      <strong>No recipes found</strong>
      No results for "${esc(term)}". Try searching in English — for example,
      "yogurt curry" instead of "kadhi", or "potato stuffed pastry" instead of "samosa".
    </div>`;
}

function showError(retryFn) {
  DOM.statusArea.innerHTML = `
    <div class="status-error">
      <strong>Something went wrong</strong>
      We couldn't load recipes right now. Check your connection and try again.
      <button type="button" class="retry-btn">Try again</button>
    </div>`;
  const retryBtn = DOM.statusArea.querySelector('.retry-btn');
  if (retryBtn && retryFn) {
    retryBtn.addEventListener('click', retryFn);
  }
}

function clearStatus() {
  DOM.statusArea.innerHTML = '';
}

// ---------------------------------------------------------------------------
// UI: Set Loading State (disable buttons)
// ---------------------------------------------------------------------------
function setLoading(loading) {
  isLoading = loading;
  const submitBtn = DOM.searchForm.querySelector('.btn-search');
  submitBtn.disabled = loading;
  DOM.randomBtn.disabled = loading;
  DOM.searchInput.disabled = loading;
  DOM.categoryBtns.forEach(btn => btn.disabled = loading);
}

// ---------------------------------------------------------------------------
// UI: Recipe Cards
// ---------------------------------------------------------------------------
function renderMealCard(meal, container) {
  const saved = isSaved(meal.id);
  const card = document.createElement('article');
  card.className = 'meal-card';
  card.setAttribute('role', 'listitem');

  const timeStr = meal.readyInMinutes ? `${meal.readyInMinutes} min` : '';
  const servStr = meal.servings ? `${meal.servings} servings` : '';
  const diets = (meal.diets || []).slice(0, 3);
  const cuisines = (meal.cuisines || []).slice(0, 2);
  const tags = [...diets, ...cuisines];

  card.innerHTML = `
    <div class="meal-card-img">
      <img src="${esc(recipeImg(meal))}" alt="${esc(meal.title)}" loading="lazy">
      <button class="meal-card-save ${saved ? 'saved' : ''}"
              aria-label="${saved ? 'Remove from saved' : 'Save recipe'}"
              data-meal-id="${meal.id}"
              title="${saved ? 'Remove from saved' : 'Save recipe'}">
        ${saved ? ICONS.bookmarkFilled : ICONS.bookmark}
      </button>
    </div>
    <div class="meal-card-body">
      <h3 class="meal-card-title">${esc(meal.title)}</h3>
      ${(timeStr || servStr) ? `
        <div class="meal-card-meta">
          ${timeStr ? `<span>${ICONS.clock} ${esc(timeStr)}</span>` : ''}
          ${servStr ? `<span>${ICONS.servings} ${esc(servStr)}</span>` : ''}
        </div>` : ''}
      ${tags.length ? `
        <div class="meal-card-tags">
          ${tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}
        </div>` : ''}
    </div>
    <button class="meal-card-action" data-meal-id="${meal.id}">View recipe</button>`;

  // Save button handler
  const saveBtn = card.querySelector('.meal-card-save');
  saveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const nowSaved = toggleSave(meal);
    saveBtn.classList.toggle('saved', nowSaved);
    saveBtn.innerHTML = nowSaved ? ICONS.bookmarkFilled : ICONS.bookmark;
    saveBtn.setAttribute('aria-label', nowSaved ? 'Remove from saved' : 'Save recipe');
    saveBtn.setAttribute('title', nowSaved ? 'Remove from saved' : 'Save recipe');
    // Update detail modal save button if open
    updateDetailSaveBtn(meal.id);
  });

  // View recipe handler
  const viewBtn = card.querySelector('.meal-card-action');
  viewBtn.addEventListener('click', () => {
    lastTriggerEl = viewBtn;
    getMealById(meal.id);
  });

  container.appendChild(card);
  setImageFallback(card.querySelector('.meal-card-img img'));
}

function renderMeals(meals) {
  DOM.mealsGrid.innerHTML = '';
  meals.forEach(meal => renderMealCard(meal, DOM.mealsGrid));
}

// ---------------------------------------------------------------------------
// UI: Saved Recipes
// ---------------------------------------------------------------------------
function renderSaved() {
  const saved = getSaved();
  const entries = Object.values(saved);
  DOM.savedEmpty.hidden = entries.length > 0;
  DOM.savedMeals.innerHTML = '';
  entries.forEach(meal => renderMealCard(meal, DOM.savedMeals));
}

// ---------------------------------------------------------------------------
// UI: Recipe Detail Modal
// ---------------------------------------------------------------------------
function renderDetail(meal) {
  const saved = isSaved(meal.id);
  const ingredients = (meal.extendedIngredients || []);
  const timeStr = meal.readyInMinutes ? `${meal.readyInMinutes} min` : '';
  const servStr = meal.servings ? `${meal.servings} servings` : '';
  const diets = meal.diets || [];
  const cuisines = meal.cuisines || [];
  const tags = [...diets, ...cuisines];

  // Parse instructions — try analyzedInstructions first, fall back to raw
  let instructionSteps = [];
  if (meal.analyzedInstructions && meal.analyzedInstructions.length > 0) {
    instructionSteps = meal.analyzedInstructions[0].steps || [];
  }

  let instructionsHTML;
  if (instructionSteps.length > 0) {
    instructionsHTML = `
      <ol class="instructions-list">
        ${instructionSteps.map(s => `<li>${esc(s.step)}</li>`).join('')}
      </ol>`;
  } else if (meal.instructions) {
    // Raw instructions — render as paragraphs, strip HTML tags
    const cleaned = meal.instructions.replace(/<[^>]*>/g, '').trim();
    instructionsHTML = `<p class="instructions-fallback">${esc(cleaned)}</p>`;
  } else {
    instructionsHTML = `<p class="instructions-fallback">Instructions are not available for this recipe.</p>`;
  }

  DOM.recipeDetail.innerHTML = `
    <img class="recipe-detail-img" src="${esc(recipeImg(meal))}" alt="${esc(meal.title)}">
    <div class="recipe-detail-body">
      <h2 class="recipe-detail-title">${esc(meal.title)}</h2>
      <div class="recipe-detail-meta">
        ${timeStr ? `<span>${ICONS.clock} ${esc(timeStr)}</span>` : ''}
        ${servStr ? `<span>${ICONS.servings} ${esc(servStr)}</span>` : ''}
      </div>
      ${tags.length ? `
        <div class="recipe-detail-tags">
          ${tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}
        </div>` : ''}
      <div class="recipe-detail-actions">
        <button class="btn btn-save-detail ${saved ? 'saved' : ''}"
                data-meal-id="${meal.id}"
                aria-label="${saved ? 'Remove from saved' : 'Save recipe'}">
          ${saved ? ICONS.bookmarkFilled : ICONS.bookmark}
          <span>${saved ? 'Saved' : 'Save'}</span>
        </button>
      </div>
      <div class="recipe-detail-section">
        <h3>Ingredients</h3>
        ${ingredients.length > 0 ? `
          <ul class="ingredients-list">
            ${ingredients.map(ing => `<li>${esc(ing.original || ing.name || '')}</li>`).join('')}
          </ul>` : '<p class="instructions-fallback">No ingredient information available.</p>'}
      </div>
      <div class="recipe-detail-section">
        <h3>Instructions</h3>
        ${instructionsHTML}
      </div>
    </div>`;

  setImageFallback(DOM.recipeDetail.querySelector('.recipe-detail-img'));

  // Detail save button handler
  const saveBtn = DOM.recipeDetail.querySelector('.btn-save-detail');
  saveBtn.addEventListener('click', () => {
    const nowSaved = toggleSave(meal);
    saveBtn.classList.toggle('saved', nowSaved);
    saveBtn.innerHTML = nowSaved
      ? `${ICONS.bookmarkFilled} <span>Saved</span>`
      : `${ICONS.bookmark} <span>Save</span>`;
    saveBtn.setAttribute('aria-label', nowSaved ? 'Remove from saved' : 'Save recipe');
    // Update card save buttons in grid
    updateCardSaveBtns(meal.id);
  });
}

function updateDetailSaveBtn(mealId) {
  const btn = DOM.recipeDetail.querySelector(`.btn-save-detail[data-meal-id="${mealId}"]`);
  if (!btn) return;
  const saved = isSaved(mealId);
  btn.classList.toggle('saved', saved);
  btn.innerHTML = saved
    ? `${ICONS.bookmarkFilled} <span>Saved</span>`
    : `${ICONS.bookmark} <span>Save</span>`;
  btn.setAttribute('aria-label', saved ? 'Remove from saved' : 'Save recipe');
}

function updateCardSaveBtns(mealId) {
  document.querySelectorAll(`.meal-card-save[data-meal-id="${mealId}"]`).forEach(btn => {
    const saved = isSaved(mealId);
    btn.classList.toggle('saved', saved);
    btn.innerHTML = saved ? ICONS.bookmarkFilled : ICONS.bookmark;
    btn.setAttribute('aria-label', saved ? 'Remove from saved' : 'Save recipe');
    btn.setAttribute('title', saved ? 'Remove from saved' : 'Save recipe');
  });
}

function openModal() {
  DOM.recipeModal.showModal();
  // Scroll modal content to top
  DOM.recipeModal.querySelector('.modal-content').scrollTop = 0;
}

function closeModal() {
  DOM.recipeModal.close();
  if (lastTriggerEl && lastTriggerEl.isConnected) {
    lastTriggerEl.focus();
  }
  lastTriggerEl = null;
}

/** Known Spoonacular cuisines — used to auto-detect cuisine searches */
const KNOWN_CUISINES = [
  'african','american','british','cajun','caribbean','chinese','eastern european',
  'european','french','german','greek','indian','irish','italian','japanese',
  'jewish','korean','latin american','mediterranean','mexican','middle eastern',
  'nordic','southern','spanish','thai','vietnamese'
];

// ---------------------------------------------------------------------------
// API: Search Recipes
// ---------------------------------------------------------------------------
async function searchMeal(term, extraParams = {}) {
  if (isLoading) return;

  const trimmed = term.trim();
  if (!trimmed) {
    DOM.searchInput.focus();
    return;
  }

  // Auto-detect cuisine names in the search term
  if (!extraParams.cuisine) {
    const lower = trimmed.toLowerCase().replace(/\s*(food|recipe|recipes|cuisine|dish|dishes)\s*/g, '').trim();
    const matched = KNOWN_CUISINES.find(c => c === lower);
    if (matched) {
      extraParams.cuisine = matched;
    }
  }

  setLoading(true);
  DOM.mealsGrid.innerHTML = '';
  clearStatus();
  showLoading('Searching recipes…');

  // Scroll to results
  document.getElementById('results').scrollIntoView({ behavior: 'smooth', block: 'start' });

  const params = {
    query: trimmed,
    number: '12',
    addRecipeInformation: 'true',
    ...extraParams,
  };

  try {
    const res = await fetch(apiUrl('/recipes/complexSearch', params));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    clearStatus();

    if (!data.results || data.results.length === 0) {
      DOM.resultHeading.innerHTML = '';
      showEmpty(trimmed);
    } else {
      DOM.resultHeading.innerHTML = `
        <h2>Results for "${esc(trimmed)}"</h2>
        <p>${data.results.length} recipe${data.results.length !== 1 ? 's' : ''} found</p>`;
      renderMeals(data.results);
    }
  } catch (err) {
    console.error('Search failed:', err);
    clearStatus();
    DOM.resultHeading.innerHTML = '';
    showError(() => searchMeal(term, extraParams));
  } finally {
    setLoading(false);
  }
}

// ---------------------------------------------------------------------------
// API: Get Recipe by ID
// ---------------------------------------------------------------------------
async function getMealById(id) {
  if (isLoading) return;

  setLoading(true);
  showLoading('Loading recipe…');

  try {
    const res = await fetch(apiUrl(`/recipes/${encodeURIComponent(id)}/information`));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    clearStatus();
    renderDetail(data);
    openModal();
  } catch (err) {
    console.error('Detail fetch failed:', err);
    clearStatus();
    showError(() => getMealById(id));
  } finally {
    setLoading(false);
  }
}

// ---------------------------------------------------------------------------
// API: Random Recipe
// ---------------------------------------------------------------------------
async function getRandomMeal() {
  if (isLoading) return;

  setLoading(true);
  DOM.mealsGrid.innerHTML = '';
  DOM.resultHeading.innerHTML = '';
  clearStatus();
  showLoading('Finding a surprise recipe…');

  document.getElementById('results').scrollIntoView({ behavior: 'smooth', block: 'start' });

  try {
    const res = await fetch(apiUrl('/recipes/random', { number: '1' }));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    clearStatus();

    if (data.recipes && data.recipes.length > 0) {
      const meal = data.recipes[0];
      DOM.resultHeading.innerHTML = `<h2>Your surprise recipe</h2>`;
      renderDetail(meal);
      openModal();
    } else {
      showEmpty('random');
    }
  } catch (err) {
    console.error('Random fetch failed:', err);
    clearStatus();
    showError(() => getRandomMeal());
  } finally {
    setLoading(false);
  }
}

// ---------------------------------------------------------------------------
// Event Listeners
// ---------------------------------------------------------------------------

// Search form
DOM.searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  clearActiveCategory();
  searchMeal(DOM.searchInput.value);
  DOM.searchInput.value = '';
});

// Random button
DOM.randomBtn.addEventListener('click', () => {
  clearActiveCategory();
  getRandomMeal();
});

// Category buttons
function clearActiveCategory() {
  activeCategory = null;
  DOM.categoryBtns.forEach(btn => btn.classList.remove('active'));
}

DOM.categoryBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const query = btn.dataset.query;
    const params = {};
    if (btn.dataset.diet) params.diet = btn.dataset.diet;
    if (btn.dataset.type) params.type = btn.dataset.type;
    if (btn.dataset.time) params.maxReadyTime = btn.dataset.time;
    if (btn.dataset.cuisine) params.cuisine = btn.dataset.cuisine;

    // Toggle category
    if (activeCategory === query) {
      clearActiveCategory();
      DOM.mealsGrid.innerHTML = '';
      DOM.resultHeading.innerHTML = '';
      clearStatus();
      return;
    }

    clearActiveCategory();
    activeCategory = query;
    btn.classList.add('active');
    searchMeal(query, params);
  });
});

// Modal close
DOM.modalClose.addEventListener('click', closeModal);

DOM.recipeModal.addEventListener('click', (e) => {
  // Close on backdrop click (click on dialog itself, not content)
  if (e.target === DOM.recipeModal) closeModal();
});

DOM.recipeModal.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

// Mobile nav
DOM.navToggle.addEventListener('click', () => {
  const expanded = DOM.navToggle.getAttribute('aria-expanded') === 'true';
  DOM.navToggle.setAttribute('aria-expanded', !expanded);
  DOM.mobileNav.hidden = expanded;
  if (!expanded) {
    // Focus first link in mobile nav
    const firstLink = DOM.mobileNav.querySelector('a');
    if (firstLink) firstLink.focus();
  }
});

// Close mobile nav on link click
DOM.mobileNav.addEventListener('click', (e) => {
  if (e.target.tagName === 'A' || e.target.closest('.mobile-nav-close')) {
    DOM.navToggle.setAttribute('aria-expanded', 'false');
    DOM.mobileNav.hidden = true;
    DOM.navToggle.focus();
  }
});

// Close mobile nav on Escape
DOM.mobileNav.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    DOM.navToggle.setAttribute('aria-expanded', 'false');
    DOM.mobileNav.hidden = true;
    DOM.navToggle.focus();
  }
});

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
renderSaved();
