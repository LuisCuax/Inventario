import { supabase, isSupabaseConfigured } from './supabase-client.js';

const TABLE_NAME = 'inventario_motos';
const BRANCH_TABLE = 'usuarios_sucursal';
const SEARCH_FIELDS = ['numero_serie', 'numero_motor', 'unidad', 'cliente', 'folio'];
const MOTO_FIELDS = [
  'folio',
  'unidad',
  'numero_serie',
  'numero_motor',
  'cliente',
  'enganche',
  'descripcion',
];

const state = {
  motos: [],
  sucursal: null,
  searchQuery: '',
  filter: 'todas', // 'todas' | 'con_cliente' | 'disponibles'
  editingId: null,
  viewingId: null,
  isSaving: false,
  isLoadingInventory: false,
};

const els = {
  authLoading: document.getElementById('auth-loading'),
  loginView: document.getElementById('login-view'),
  dashboardView: document.getElementById('dashboard-view'),
  configWarning: document.getElementById('config-warning'),
  loginForm: document.getElementById('login-form'),
  loginEmail: document.getElementById('login-email'),
  loginPassword: document.getElementById('login-password'),
  loginError: document.getElementById('login-error'),
  btnLogin: document.getElementById('btn-login'),

  branchBadge: document.getElementById('branch-badge'),
  totalCount: document.getElementById('total-count'),
  btnNewMoto: document.getElementById('btn-new-moto'),
  btnLogout: document.getElementById('btn-logout'),

  searchInput: document.getElementById('search-input'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  filterButtons: document.querySelectorAll('.filter-btn'),

  inventoryLoading: document.getElementById('inventory-loading'),
  inventoryEmpty: document.getElementById('inventory-empty'),
  emptyTitle: document.getElementById('empty-title'),
  emptySubtitle: document.getElementById('empty-subtitle'),
  tableWrapper: document.getElementById('inventory-table-wrapper'),
  tableBody: document.getElementById('inventory-table-body'),
  cardsContainer: document.getElementById('inventory-cards-container'),

  motoModal: document.getElementById('moto-modal'),
  modalTitle: document.getElementById('modal-title'),
  motoForm: document.getElementById('moto-form'),
  motoFormError: document.getElementById('moto-form-error'),
  btnSaveMoto: document.getElementById('btn-save-moto'),

  noteModal: document.getElementById('note-modal'),
  noteFolio: document.getElementById('note-folio'),
  noteModalTitle: document.getElementById('note-modal-title'),
  noteSerie: document.getElementById('note-serie'),
  noteMotor: document.getElementById('note-motor'),
  noteCliente: document.getElementById('note-cliente'),
  noteEnganche: document.getElementById('note-enganche'),
  noteDescripcion: document.getElementById('note-descripcion'),
  btnNoteEdit: document.getElementById('btn-note-edit'),

  toastContainer: document.getElementById('toast-container'),
};

// ============================================================================
// UTILIDADES
// ============================================================================

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function displayValue(value, fallback = '—') {
  const text = String(value ?? '').trim();
  return text ? escapeHtml(text) : `<span class="text-slate-400">${fallback}</span>`;
}

function hasCliente(moto) {
  return String(moto?.cliente ?? '').trim() !== '';
}

function hasNota(moto) {
  return String(moto?.descripcion ?? '').trim() !== '';
}

function sortMotos(list) {
  return [...list].sort((a, b) => {
    if (a.created_at && b.created_at && a.created_at !== b.created_at) {
      return b.created_at.localeCompare(a.created_at);
    }
    const numA = Number(a.id);
    const numB = Number(b.id);
    if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
      return numB - numA;
    }
    return String(b.id ?? '').localeCompare(String(a.id ?? ''));
  });
}

function showToast(message, type = 'success') {
  const isError = type === 'error';
  const toast = document.createElement('div');
  toast.className = [
    'pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg border transition-all duration-200',
    isError
      ? 'bg-red-950 text-red-50 border-red-800'
      : 'bg-slate-900 text-white border-slate-700',
  ].join(' ');
  toast.innerHTML = `<span>${escapeHtml(message)}</span>`;

  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-1');
    setTimeout(() => toast.remove(), 200);
  }, 3200);
}

// ============================================================================
// AUTENTICACIÓN Y VISTAS
// ============================================================================

function showLoginView() {
  els.authLoading.classList.add('hidden');
  els.dashboardView.classList.add('hidden');
  els.loginView.classList.remove('hidden');

  if (!isSupabaseConfigured()) {
    els.configWarning.classList.remove('hidden');
  } else {
    els.configWarning.classList.add('hidden');
  }
}

async function fetchUserBranch(session = null) {
  const user = session?.user ?? (await supabase.auth.getUser()).data?.user;
  if (!user) {
    state.sucursal = null;
    els.branchBadge.classList.add('hidden');
    return null;
  }

  const { data, error } = await supabase
    .from(BRANCH_TABLE)
    .select('sucursal')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) throw error;

  state.sucursal = data?.sucursal ?? null;
  if (state.sucursal) {
    els.branchBadge.textContent = `Sucursal: ${state.sucursal}`;
    els.branchBadge.classList.remove('hidden');
  } else {
    els.branchBadge.classList.add('hidden');
  }
  return state.sucursal;
}

async function showDashboardView(session = null) {
  els.authLoading.classList.add('hidden');
  els.loginView.classList.add('hidden');
  els.dashboardView.classList.remove('hidden');

  try {
    await fetchUserBranch(session);
  } catch (err) {
    console.error('Error al obtener sucursal del usuario:', err);
    state.sucursal = null;
    els.branchBadge.classList.add('hidden');
    showToast(err?.message || 'No se pudo obtener la sucursal del usuario.', 'error');
  }

  if (!state.sucursal) {
    state.motos = [];
    els.btnNewMoto.disabled = true;
    els.btnNewMoto.classList.add('opacity-50', 'cursor-not-allowed');
    renderInventory();
    return;
  }

  els.btnNewMoto.disabled = false;
  els.btnNewMoto.classList.remove('opacity-50', 'cursor-not-allowed');
  await fetchMotos();
}

async function initAuth() {
  if (!isSupabaseConfigured()) {
    showLoginView();
    return;
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;

    if (data?.session) {
      await showDashboardView(data.session);
    } else {
      showLoginView();
    }
  } catch (err) {
    console.error('Error al verificar sesión:', err);
    showLoginView();
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session) {
      if (els.dashboardView.classList.contains('hidden')) {
        showDashboardView(session);
      }
    } else if (event === 'SIGNED_OUT') {
      state.motos = [];
      state.sucursal = null;
      els.branchBadge.classList.add('hidden');
      closeModal(els.motoModal);
      closeModal(els.noteModal);
      showLoginView();
    }
  });
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  els.loginError.classList.add('hidden');

  if (!isSupabaseConfigured()) {
    els.loginError.textContent =
      'Primero configura SUPABASE_URL y SUPABASE_ANON_KEY en supabase-client.js.';
    els.loginError.classList.remove('hidden');
    return;
  }

  const email = els.loginEmail.value.trim();
  const password = els.loginPassword.value;

  els.btnLogin.disabled = true;
  els.btnLogin.textContent = 'Ingresando...';

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;

    els.loginForm.reset();
    await showDashboardView(data?.session ?? null);
  } catch (err) {
    els.loginError.textContent =
      err?.message === 'Invalid login credentials'
        ? 'Correo o contraseña incorrectos.'
        : err?.message || 'No se pudo iniciar sesión.';
    els.loginError.classList.remove('hidden');
  } finally {
    els.btnLogin.disabled = false;
    els.btnLogin.textContent = 'Ingresar';
  }
}

async function handleLogout() {
  els.btnLogout.disabled = true;
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    showLoginView();
  } catch (err) {
    showToast(err?.message || 'Error al cerrar sesión.', 'error');
  } finally {
    els.btnLogout.disabled = false;
  }
}

// ============================================================================
// CRUD CONTRA SUPABASE (inventario_motos)
// ============================================================================

async function fetchMotos() {
  state.isLoadingInventory = true;
  renderInventory();

  try {
    const { data, error } = await supabase.from(TABLE_NAME).select('*');
    if (error) throw error;

    state.motos = sortMotos(data ?? []);
  } catch (err) {
    console.error('Error al cargar inventario:', err);
    showToast(err?.message || 'No se pudo cargar el inventario.', 'error');
  } finally {
    state.isLoadingInventory = false;
    renderInventory();
  }
}

function getFormPayload() {
  const payload = {};
  for (const field of MOTO_FIELDS) {
    const input = els.motoForm.elements.namedItem(field);
    payload[field] = input ? input.value.trim() : '';
  }
  return payload;
}

async function handleSaveMoto(event) {
  event.preventDefault();
  if (state.isSaving) return;

  if (!state.sucursal) {
    els.motoFormError.textContent = 'Tu usuario no tiene una sucursal asignada.';
    els.motoFormError.classList.remove('hidden');
    return;
  }

  els.motoFormError.classList.add('hidden');
  state.isSaving = true;
  els.btnSaveMoto.disabled = true;
  els.btnSaveMoto.textContent = 'Guardando...';

  const payload = {
    ...getFormPayload(),
    sucursal: state.sucursal,
  };

  try {
    if (state.editingId !== null) {
      const { data, error } = await supabase
        .from(TABLE_NAME)
        .update(payload)
        .eq('id', state.editingId)
        .select()
        .single();

      if (error) throw error;

      state.motos = sortMotos(
        state.motos.map((item) => (String(item.id) === String(state.editingId) ? data : item))
      );
      showToast('Motocicleta actualizada.');
    } else {
      const { data, error } = await supabase
        .from(TABLE_NAME)
        .insert([payload])
        .select()
        .single();

      if (error) throw error;

      state.motos = sortMotos([data, ...state.motos]);
      showToast('Motocicleta agregada al inventario.');
    }

    closeModal(els.motoModal);
    renderInventory();
  } catch (err) {
    console.error('Error al guardar motocicleta:', err);
    els.motoFormError.textContent = err?.message || 'No se pudo guardar el registro.';
    els.motoFormError.classList.remove('hidden');
  } finally {
    state.isSaving = false;
    els.btnSaveMoto.disabled = false;
    els.btnSaveMoto.textContent = 'Guardar';
  }
}

async function handleDeleteMoto(id) {
  const moto = state.motos.find((item) => String(item.id) === String(id));
  if (!moto) return;

  const label = moto.unidad?.trim() || moto.folio?.trim() || 'este registro';
  const confirmed = window.confirm(`¿Eliminar "${label}" del inventario? Esta acción no se puede deshacer.`);
  if (!confirmed) return;

  try {
    const { error } = await supabase.from(TABLE_NAME).delete().eq('id', moto.id);
    if (error) throw error;

    state.motos = state.motos.filter((item) => String(item.id) !== String(moto.id));
    renderInventory();
    showToast('Registro eliminado.');
  } catch (err) {
    console.error('Error al eliminar motocicleta:', err);
    showToast(err?.message || 'No se pudo eliminar el registro.', 'error');
  }
}

// ============================================================================
// FILTRADO Y RENDERIZADO
// ============================================================================

function getFilteredMotos() {
  const normalizedQuery = normalizeText(state.searchQuery);

  return state.motos.filter((moto) => {
    if (state.filter === 'con_cliente' && !hasCliente(moto)) return false;
    if (state.filter === 'disponibles' && hasCliente(moto)) return false;

    if (!normalizedQuery) return true;

    return SEARCH_FIELDS.some((field) => normalizeText(moto[field]).includes(normalizedQuery));
  });
}

function updateCounter(visibleCount, totalCount) {
  const noun = visibleCount === 1 ? 'unidad' : 'unidades';
  if (visibleCount !== totalCount && totalCount > 0) {
    els.totalCount.textContent = `${visibleCount} de ${totalCount} ${noun}`;
  } else {
    els.totalCount.textContent = `${visibleCount} ${noun}`;
  }
}

function updateFilterButtons() {
  els.filterButtons.forEach((btn) => {
    const isActive = btn.dataset.filter === state.filter;
    btn.classList.toggle('bg-slate-900', isActive);
    btn.classList.toggle('text-white', isActive);
    btn.classList.toggle('shadow-sm', isActive);
    btn.classList.toggle('text-slate-600', !isActive);
    btn.classList.toggle('hover:text-slate-900', !isActive);
  });
}

function renderStatusBadge(moto) {
  if (hasCliente(moto)) {
    return '<span class="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-white">Con cliente</span>';
  }
  return '<span class="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Disponible</span>';
}

function renderTableRows(motos) {
  els.tableBody.innerHTML = motos
    .map((moto) => {
      const idAttr = escapeHtml(moto.id);
      const noteIndicator = hasNota(moto)
        ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
        : 'text-slate-400 bg-white hover:bg-slate-100 hover:text-slate-700';

      return `
        <tr
          data-action="view"
          data-id="${idAttr}"
          class="hover:bg-slate-50/90 cursor-pointer transition-colors group"
          title="Clic para ver nota y detalles"
        >
          <td class="px-4 py-3.5 font-normal text-slate-800">
            <div class="flex items-center gap-2">
              <span>${displayValue(moto.unidad, 'Sin especificar')}</span>
              ${!hasCliente(moto) ? '<span class="inline-block h-2 w-2 rounded-full bg-emerald-500 shrink-0" title="Disponible"></span>' : ''}
            </div>
          </td>
          <td class="px-4 py-3.5 font-mono font-bold text-sm text-slate-900 whitespace-nowrap">
            ${displayValue(moto.numero_serie)}
          </td>
          <td class="px-4 py-3.5 font-mono font-bold text-sm text-slate-900 whitespace-nowrap">
            ${displayValue(moto.numero_motor)}
          </td>
          <td class="px-4 py-3.5 font-semibold text-slate-900 whitespace-nowrap">
            ${displayValue(moto.folio)}
          </td>
          <td class="px-4 py-3.5 text-slate-800">
            ${hasCliente(moto) ? escapeHtml(moto.cliente.trim()) : '<span class="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-sm font-semibold text-emerald-700">Disponible</span>'}
          </td>
          <td class="px-4 py-3.5 text-slate-800 whitespace-nowrap">
            ${displayValue(moto.enganche)}
          </td>
          <td class="px-4 py-3.5 text-right whitespace-nowrap">
            <div class="inline-flex items-center justify-end gap-1.5">
              <button
                type="button"
                data-action="view"
                data-id="${idAttr}"
                class="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold transition-colors ${noteIndicator}"
              >
                Descripción
              </button>
              <button
                type="button"
                data-action="edit"
                data-id="${idAttr}"
                class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              >
                Editar
              </button>
              <button
                type="button"
                data-action="delete"
                data-id="${idAttr}"
                class="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors"
              >
                Eliminar
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderMobileCards(motos) {
  els.cardsContainer.innerHTML = motos
    .map((moto) => {
      const idAttr = escapeHtml(moto.id);
      const notaPreview = hasNota(moto)
        ? `<p class="mt-2.5 text-sm text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 line-clamp-2">${escapeHtml(moto.descripcion.trim())}</p>`
        : '';

      return `
        <article
          data-action="view"
          data-id="${idAttr}"
          class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm active:bg-slate-50 transition-colors cursor-pointer"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                ${renderStatusBadge(moto)}
              </div>
              <h3 class="mt-1.5 text-lg font-normal text-slate-900 leading-snug">
                ${displayValue(moto.unidad, 'Unidad sin especificar')}
              </h3>
            </div>
          </div>

          <dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm border-t border-slate-100 pt-3">
            <div>
              <dt class="font-semibold uppercase tracking-wide text-slate-400 text-xs">No. Serie</dt>
              <dd class="mt-0.5 font-mono font-bold text-slate-900 break-all">${displayValue(moto.numero_serie)}</dd>
            </div>
            <div>
              <dt class="font-semibold uppercase tracking-wide text-slate-400 text-xs">No. Motor</dt>
              <dd class="mt-0.5 font-mono font-bold text-slate-900 break-all">${displayValue(moto.numero_motor)}</dd>
            </div>
            <div>
              <dt class="font-semibold uppercase tracking-wide text-slate-400 text-xs">Folio</dt>
              <dd class="mt-0.5 font-semibold text-slate-900">${displayValue(moto.folio)}</dd>
            </div>
            <div>
              <dt class="font-semibold uppercase tracking-wide text-slate-400 text-xs">Cliente</dt>
              <dd class="mt-0.5 font-medium text-slate-900">${displayValue(moto.cliente)}</dd>
            </div>
            <div>
              <dt class="font-semibold uppercase tracking-wide text-slate-400 text-xs">Enganche</dt>
              <dd class="mt-0.5 font-medium text-slate-900">${displayValue(moto.enganche)}</dd>
            </div>
          </dl>

          ${notaPreview}

          <div class="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              data-action="view"
              data-id="${idAttr}"
              class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Descripción
            </button>
            <button
              type="button"
              data-action="edit"
              data-id="${idAttr}"
              class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Editar
            </button>
            <button
              type="button"
              data-action="delete"
              data-id="${idAttr}"
              class="rounded-xl border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              Eliminar
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderInventory() {
  if (state.isLoadingInventory) {
    els.inventoryLoading.classList.remove('hidden');
    els.inventoryEmpty.classList.add('hidden');
    els.tableWrapper.classList.remove('md:block');
    els.cardsContainer.classList.add('hidden');
    return;
  }

  els.inventoryLoading.classList.add('hidden');

  if (!state.sucursal) {
    updateCounter(0, 0);
    els.emptyTitle.textContent = 'Sin sucursal asignada';
    els.emptySubtitle.textContent =
      'Tu usuario aún no tiene asignada una sucursal (Centro, Brisas o Itzaes). Pide al administrador asignarla en la tabla usuarios_sucursal.';
    els.inventoryEmpty.classList.remove('hidden');
    els.tableWrapper.classList.remove('md:block');
    els.cardsContainer.classList.add('hidden');
    els.tableBody.innerHTML = '';
    els.cardsContainer.innerHTML = '';
    return;
  }

  const filtered = getFilteredMotos();
  updateCounter(filtered.length, state.motos.length);

  if (filtered.length === 0) {
    const hasActiveSearchOrFilter = state.searchQuery.trim() !== '' || state.filter !== 'todas';
    els.emptyTitle.textContent = hasActiveSearchOrFilter
      ? 'Sin coincidencias'
      : 'No hay motocicletas registradas';
    els.emptySubtitle.textContent = hasActiveSearchOrFilter
      ? 'Prueba con otro término de búsqueda o cambia el filtro.'
      : 'Agrega una unidad nueva usando el botón "+ Nueva Moto".';

    els.inventoryEmpty.classList.remove('hidden');
    els.tableWrapper.classList.remove('md:block');
    els.cardsContainer.classList.add('hidden');
    els.tableBody.innerHTML = '';
    els.cardsContainer.innerHTML = '';
    return;
  }

  els.inventoryEmpty.classList.add('hidden');
  els.tableWrapper.classList.add('md:block');
  els.cardsContainer.classList.remove('hidden');

  renderTableRows(filtered);
  renderMobileCards(filtered);
}

// ============================================================================
// MODALES
// ============================================================================

function openModal(modalEl) {
  modalEl.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeModal(modalEl) {
  modalEl.classList.add('hidden');
  if (els.motoModal.classList.contains('hidden') && els.noteModal.classList.contains('hidden')) {
    document.body.classList.remove('overflow-hidden');
  }
}

function openMotoModal(moto = null) {
  els.motoForm.reset();
  els.motoFormError.classList.add('hidden');

  if (moto) {
    state.editingId = moto.id;
    els.modalTitle.textContent = 'Editar Motocicleta';
    for (const field of MOTO_FIELDS) {
      const input = els.motoForm.elements.namedItem(field);
      if (input) input.value = moto[field] ?? '';
    }
  } else {
    state.editingId = null;
    els.modalTitle.textContent = 'Nueva Motocicleta';
  }

  openModal(els.motoModal);
  els.motoForm.elements.namedItem('unidad')?.focus();
}

function openNoteModal(id) {
  const moto = state.motos.find((item) => String(item.id) === String(id));
  if (!moto) return;

  state.viewingId = moto.id;
  els.noteFolio.textContent = moto.folio?.trim() ? `Folio: ${moto.folio.trim()}` : 'Sin folio';
  els.noteModalTitle.textContent = moto.unidad?.trim() || 'Unidad sin especificar';
  els.noteSerie.textContent = moto.numero_serie?.trim() || '—';
  els.noteMotor.textContent = moto.numero_motor?.trim() || '—';
  els.noteCliente.textContent = moto.cliente?.trim() || 'Disponible';
  els.noteEnganche.textContent = moto.enganche?.trim() || '—';

  const noteText = String(moto.descripcion ?? '').trim();
  els.noteDescripcion.textContent = noteText || 'Sin descripción.';
  els.noteDescripcion.classList.toggle('text-slate-400', !noteText);
  els.noteDescripcion.classList.toggle('italic', !noteText);

  openModal(els.noteModal);
}

function handleInventoryClick(event) {
  const actionTarget = event.target.closest('[data-action]');
  if (!actionTarget) return;

  const { action, id } = actionTarget.dataset;
  if (!id) return;

  if (action === 'edit') {
    event.stopPropagation();
    const moto = state.motos.find((item) => String(item.id) === String(id));
    if (moto) openMotoModal(moto);
  } else if (action === 'delete') {
    event.stopPropagation();
    handleDeleteMoto(id);
  } else if (action === 'view') {
    openNoteModal(id);
  }
}

// ============================================================================
// EVENTOS E INICIALIZACIÓN
// ============================================================================

function bindEvents() {
  els.loginForm.addEventListener('submit', handleLoginSubmit);
  els.btnLogout.addEventListener('click', handleLogout);
  els.btnNewMoto.addEventListener('click', () => openMotoModal(null));
  els.motoForm.addEventListener('submit', handleSaveMoto);

  els.searchInput.addEventListener('input', (event) => {
    state.searchQuery = event.target.value;
    els.btnClearSearch.classList.toggle('hidden', state.searchQuery.length === 0);
    renderInventory();
  });

  els.btnClearSearch.addEventListener('click', () => {
    state.searchQuery = '';
    els.searchInput.value = '';
    els.btnClearSearch.classList.add('hidden');
    els.searchInput.focus();
    renderInventory();
  });

  els.filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      updateFilterButtons();
      renderInventory();
    });
  });

  els.tableBody.addEventListener('click', handleInventoryClick);
  els.cardsContainer.addEventListener('click', handleInventoryClick);

  els.btnNoteEdit.addEventListener('click', () => {
    const id = state.viewingId;
    closeModal(els.noteModal);
    const moto = state.motos.find((item) => String(item.id) === String(id));
    if (moto) openMotoModal(moto);
  });

  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => {
      const targetId = el.dataset.closeModal;
      const modal = document.getElementById(targetId);
      if (modal) closeModal(modal);
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!els.motoModal.classList.contains('hidden')) {
        closeModal(els.motoModal);
      } else if (!els.noteModal.classList.contains('hidden')) {
        closeModal(els.noteModal);
      }
    }
  });
}

bindEvents();
initAuth();
