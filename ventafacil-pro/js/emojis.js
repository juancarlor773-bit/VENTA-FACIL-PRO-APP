/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — emojis.js
   Selector visual de emojis para productos y navegación.

   Uso:
     EmojiPicker.init()          — inicializa al cargar
     EmojiPicker.abrir(inputId, previewId, pickerId, gridId)
     EmojiPicker.cerrar()
═══════════════════════════════════════════════════════════ */

const EmojiPicker = (() => {
  'use strict';

  /* ─────────────────────────────────────────────────────────
     CATÁLOGO DE EMOJIS POR CATEGORÍA
  ───────────────────────────────────────────────────────── */
  const EMOJIS = {
    frutas: [
      '🍎','🍊','🍋','🍇','🍓','🫐','🍈','🍑','🍒','🥭',
      '🍍','🥥','🥝','🍅','🍆','🥑','🫒','🌽','🥕','🧅',
      '🧄','🥔','🍠','🥦','🥬','🥒','🌶️','🫑','🫛','🍄',
    ],
    bebidas: [
      '🥤','🧃','🍵','☕','🧋','🥛','🍺','🍻','🍷','🧉',
      '🍹','🍸','🥂','🫖','💧','🧊','🍾','🥃','🫗','🍶',
    ],
    abarrotes: [
      '🛒','🍞','🥐','🥖','🧀','🥚','🍳','🧈','🫙','🥫',
      '🍯','🍫','🍬','🍭','🍿','🧂','🫘','🌾','🍚','🍜',
      '🍝','🧆','🫓','🥨','🥞','🧇','🥓','🥩','🍖','🍗',
    ],
    carnes: [
      '🥩','🍖','🍗','🥓','🌭','🍔','🌮','🌯','🫔','🥙',
      '🧆','🍤','🦐','🦑','🦞','🦀','🐟','🐠','🐡','🦈',
    ],
    lacteos: [
      '🥛','🧀','🍦','🍧','🍨','🍰','🎂','🧁','🥧','🍮',
      '🍩','🍪','🧇','🥞','🫙','🍯','🧈','🐄','🐐','🥚',
    ],
    limpieza: [
      '🧹','🧺','🧻','🧼','🪣','🧽','🪥','🪒','💊','🩺',
      '🧴','🧷','🪤','🗑️','🔧','🪛','🔑','🪝','🧲','💡',
    ],
    papeleria: [
      '✏️','🖊️','🖋️','📝','📖','📚','📓','📔','📒','📕',
      '📗','📘','📙','📌','📍','📎','🖇️','✂️','🗃️','🗂️',
      '📋','📊','📈','📉','🗒️','🗓️','📅','📆','🗑️','🖨️',
    ],
    otros: [
      '📦','🎁','🏷️','💰','💵','💳','🏪','🏬','🏭','🎪',
      '⭐','🌟','💫','✨','🔥','💥','🎯','🏆','🥇','🎊',
      '🎉','🎈','🎀','🛍️','👜','👝','🎒','🧳','💼','🔖',
      '🍽️','🥄','🍴','🔪','🥢','🫕','🍲','🥣','🥗','🧁',
    ],
  };

  /* ─────────────────────────────────────────────────────────
     ESTADO INTERNO
  ───────────────────────────────────────────────────────── */
  let _inputActivo   = null;  /* ID del input hidden */
  let _previewActivo = null;  /* ID del botón preview */
  let _pickerActivo  = null;  /* ID del contenedor picker */
  let _gridActivo    = null;  /* ID del grid */
  let _catActiva     = 'frutas';
  let _targetNavIcon = null;  /* ID del span de nav a actualizar */


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN
  ───────────────────────────────────────────────────────── */
  function init() {
    _bindEventosGlobales();
    _cargarIconosGuardados();
  }

  /** Carga íconos personalizados guardados en config */
  function _cargarIconosGuardados() {
    const cfg = DB.Config.obtener();
    if (!cfg.iconos) return;

    Object.entries(cfg.iconos).forEach(([navId, emoji]) => {
      const el = document.getElementById(navId);
      if (el) el.textContent = emoji;

      /* Sincronizar botón de config si existe */
      const btnConfig = document.querySelector(`[data-nav-icon="${navId}"]`);
      if (btnConfig) btnConfig.textContent = emoji;
    });
  }


  /* ─────────────────────────────────────────────────────────
     ABRIR PICKER
  ───────────────────────────────────────────────────────── */

  /**
   * Abre el picker para un producto.
   * Se llama al hacer clic en #p-emoji-preview.
   */
  function abrirParaProducto() {
    _inputActivo   = 'p-emoji';
    _previewActivo = 'p-emoji-preview';
    _pickerActivo  = 'emoji-picker';
    _gridActivo    = 'emoji-grid';
    _targetNavIcon = null;

    const picker = document.getElementById('emoji-picker');
    if (!picker) return;

    /* Toggle: si ya está abierto, cerrarlo */
    if (!picker.hidden) {
      cerrar();
      return;
    }

    picker.hidden = false;
    _renderGrid(_gridActivo, _catActiva);
    _activarTab('emoji-picker', _catActiva);

    /* Scroll suave al picker */
    setTimeout(() => picker.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  }

  /**
   * Abre el picker para un ícono de navegación.
   * Se llama al hacer clic en un botón cfg-icon-*.
   */
  function abrirParaNav(btnEl) {
    _targetNavIcon = btnEl.dataset.navIcon;
    _previewActivo = btnEl.id;
    _pickerActivo  = 'emoji-picker-nav';
    _gridActivo    = 'emoji-grid-nav';
    _inputActivo   = null;

    const picker = document.getElementById('emoji-picker-nav');
    if (!picker) return;

    /* Cerrar si ya estaba abierto con el mismo botón */
    if (!picker.hidden && _previewActivo === btnEl.id) {
      cerrar();
      return;
    }

    /* Cerrar cualquier picker abierto */
    cerrar();

    picker.hidden = false;
    _renderGrid(_gridActivo, _catActiva);
    _activarTab('emoji-picker-nav', _catActiva);
  }


  /* ─────────────────────────────────────────────────────────
     CERRAR PICKER
  ───────────────────────────────────────────────────────── */
  function cerrar() {
    ['emoji-picker', 'emoji-picker-nav'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    _inputActivo   = null;
    _previewActivo = null;
    _pickerActivo  = null;
    _gridActivo    = null;
    _targetNavIcon = null;
  }


  /* ─────────────────────────────────────────────────────────
     SELECCIONAR EMOJI
  ───────────────────────────────────────────────────────── */
  function _seleccionar(emoji) {
    if (!emoji) return;

    /* Caso 1: picker de producto → actualizar input hidden + preview */
    if (_inputActivo) {
      const input   = document.getElementById(_inputActivo);
      const preview = document.getElementById(_previewActivo);
      if (input)   input.value       = emoji;
      if (preview) preview.textContent = emoji;
    }

    /* Caso 2: picker de nav → actualizar ícono del menú + guardar en config */
    if (_targetNavIcon) {
      const preview  = document.getElementById(_previewActivo);
      const navSpan  = document.getElementById(_targetNavIcon);

      if (preview)  preview.textContent  = emoji;
      if (navSpan)  navSpan.textContent  = emoji;

      /* Guardar en config */
      const cfg    = DB.Config.obtener();
      const iconos = cfg.iconos || {};
      iconos[_targetNavIcon] = emoji;
      DB.Config.guardar({ iconos });

      Utils.Toast.ok(`Ícono actualizado ${emoji}`);
    }

    cerrar();
    Utils.DOM.pop(document.getElementById(_previewActivo));
  }


  /* ─────────────────────────────────────────────────────────
     RENDER DEL GRID DE EMOJIS
  ───────────────────────────────────────────────────────── */
  function _renderGrid(gridId, categoria) {
    const grid   = document.getElementById(gridId);
    if (!grid) return;

    const lista  = EMOJIS[categoria] || EMOJIS.otros;
    grid.innerHTML = lista.map(e => `
      <button
        type="button"
        class="emoji-opcion"
        data-emoji="${e}"
        aria-label="${e}"
        title="${e}"
      >${e}</button>
    `).join('');
  }

  /** Marca el tab activo en un picker */
  function _activarTab(pickerId, catActiva) {
    const picker = document.getElementById(pickerId);
    if (!picker) return;
    picker.querySelectorAll('.emoji-tab').forEach(tab => {
      const activo = tab.dataset.cat === catActiva;
      tab.classList.toggle('emoji-tab--active', activo);
      tab.setAttribute('aria-selected', activo ? 'true' : 'false');
    });
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS GLOBALES
  ───────────────────────────────────────────────────────── */
  function _bindEventosGlobales() {

    /* Abrir picker de producto */
    document.getElementById('p-emoji-preview')
      ?.addEventListener('click', abrirParaProducto);

    /* Abrir picker de nav (delegado) */
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-nav-icon]');
      if (btn) {
        abrirParaNav(btn);
        return;
      }

      /* Clic en tab de categoría */
      const tab = e.target.closest('.emoji-tab');
      if (tab && _pickerActivo) {
        _catActiva = tab.dataset.cat;
        _renderGrid(_gridActivo, _catActiva);
        _activarTab(_pickerActivo, _catActiva);
        return;
      }

      /* Clic en opción de emoji */
      const opcion = e.target.closest('.emoji-opcion');
      if (opcion) {
        _seleccionar(opcion.dataset.emoji);
        return;
      }

      /* Clic fuera del picker → cerrar */
      const dentroProducto = e.target.closest('#emoji-picker') ||
                              e.target.closest('#p-emoji-preview');
      const dentroNav      = e.target.closest('#emoji-picker-nav') ||
                              e.target.closest('[data-nav-icon]');

      if (!dentroProducto && !dentroNav) {
        cerrar();
      }
    });

    /* Cerrar con Escape */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') cerrar();
    });
  }


  /* ─────────────────────────────────────────────────────────
     API PÚBLICA
  ───────────────────────────────────────────────────────── */
  return {
    init,
    cerrar,
    EMOJIS,
  };

})();

window.EmojiPicker = EmojiPicker;
