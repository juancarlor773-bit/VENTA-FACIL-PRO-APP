/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — utils.js
   Utilidades compartidas por todos los módulos.

   Contenido:
     1. BroadcastChannel  — sincronización entre pestañas
     2. Toasts            — notificaciones visuales
     3. Modales           — abrir / cerrar
     4. Confirmación      — modal de confirmación genérico
     5. Formateo          — fechas, horas, números
     6. DOM               — helpers de selección y renderizado
     7. Validación        — helpers de formularios
     8. Inventario        — alertas de stock bajo
═══════════════════════════════════════════════════════════ */

const Utils = (() => {

  /* ─────────────────────────────────────────────────────────
     1. BROADCASTCHANNEL
     Sincroniza eventos entre pestañas del mismo origen.
     La cajera emite → el dashboard escucha → se actualiza.

     Eventos disponibles:
       'venta:nueva'     → { venta }
       'producto:cambio' → { producto }
       'gasto:nuevo'     → { gasto }
       'stock:bajo'      → { producto }
       'db:reset'        → {}
  ───────────────────────────────────────────────────────── */
  const Canal = (() => {
    /* BroadcastChannel solo está disponible en navegadores modernos */
    const soportado = typeof BroadcastChannel !== 'undefined';
    let canal       = null;
    const oyentes   = {}; /* { evento: [callbacks] } */

    function init() {
      if (!soportado) {
        console.warn('[Canal] BroadcastChannel no disponible. Usando storage event.');
        /* Fallback: escuchar el evento storage como alternativa */
        window.addEventListener('storage', (e) => {
          if (e.key === 'vf_broadcast') {
            try {
              const msg = JSON.parse(e.newValue);
              _despachar(msg);
            } catch { /* ignorar */ }
          }
        });
        return;
      }

      canal = new BroadcastChannel('ventafacil_pro');
      canal.onmessage = (e) => _despachar(e.data);
    }

    /** Emite un evento a otras pestañas */
    function emitir(evento, datos = {}) {
      const msg = { evento, datos, ts: Date.now() };

      if (soportado && canal) {
        canal.postMessage(msg);
      } else {
        /* Fallback localStorage */
        try {
          localStorage.setItem('vf_broadcast', JSON.stringify(msg));
          /* Limpiar inmediatamente para permitir repetir el mismo evento */
          setTimeout(() => localStorage.removeItem('vf_broadcast'), 100);
        } catch { /* ignorar */ }
      }
    }

    /** Registra un callback para un evento */
    function escuchar(evento, callback) {
      if (!oyentes[evento]) oyentes[evento] = [];
      oyentes[evento].push(callback);
    }

    /** Elimina un callback */
    function dejar(evento, callback) {
      if (!oyentes[evento]) return;
      oyentes[evento] = oyentes[evento].filter(cb => cb !== callback);
    }

    /** Despacha el mensaje a los oyentes locales */
    function _despachar(msg) {
      if (!msg || !msg.evento) return;
      const lista = oyentes[msg.evento] || [];
      lista.forEach(cb => {
        try { cb(msg.datos, msg.ts); }
        catch (e) { console.error('[Canal] Error en oyente:', e); }
      });
      /* También despachar oyentes de '*' (escucha global) */
      const todos = oyentes['*'] || [];
      todos.forEach(cb => {
        try { cb(msg.evento, msg.datos, msg.ts); }
        catch (e) { console.error('[Canal] Error en oyente global:', e); }
      });
    }

    return { init, emitir, escuchar, dejar };
  })();


  /* ─────────────────────────────────────────────────────────
     2. TOASTS — Notificaciones temporales
  ───────────────────────────────────────────────────────── */
  const Toast = (() => {
    let contenedor = null;

    function _getContenedor() {
      if (!contenedor) {
        contenedor = document.getElementById('toast-container');
      }
      return contenedor;
    }

    /**
     * Muestra un toast.
     * @param {string} mensaje
     * @param {'success'|'error'|'warning'|'info'} tipo
     * @param {number} duracion — ms (default 3000)
     */
    function mostrar(mensaje, tipo = 'success', duracion = 3000) {
      const c = _getContenedor();
      if (!c) return;

      const iconos = {
        success: '✅',
        error:   '❌',
        warning: '⚠️',
        info:    'ℹ️',
      };

      const el = document.createElement('div');
      el.className = `toast toast--${tipo}`;
      el.setAttribute('role', 'alert');
      el.innerHTML = `
        <span class="toast__icon" aria-hidden="true">${iconos[tipo] || '💬'}</span>
        <span class="toast__msg">${mensaje}</span>
      `;

      c.appendChild(el);

      /* Auto-remover */
      setTimeout(() => {
        el.classList.add('toast--saliendo');
        el.addEventListener('animationend', () => el.remove(), { once: true });
      }, duracion);
    }

    /* Atajos */
    const ok      = (msg, dur) => mostrar(msg, 'success', dur);
    const error   = (msg, dur) => mostrar(msg, 'error',   dur);
    const alerta  = (msg, dur) => mostrar(msg, 'warning', dur);
    const info    = (msg, dur) => mostrar(msg, 'info',    dur);

    return { mostrar, ok, error, alerta, info };
  })();


  /* ─────────────────────────────────────────────────────────
     3. MODALES — Abrir y cerrar
  ───────────────────────────────────────────────────────── */
  const Modal = (() => {

    /** Abre un modal por su ID */
    function abrir(id) {
      const modal = document.getElementById(id);
      if (!modal) return;
      modal.hidden = false;
      document.body.style.overflow = 'hidden';

      /* Focus trap: enfocar primer input o botón */
      setTimeout(() => {
        const primero = modal.querySelector(
          'input:not([hidden]):not([disabled]), select, textarea, button:not([data-close-modal])'
        );
        if (primero) primero.focus();
      }, 280); /* Esperar animación */
    }

    /** Cierra un modal por su ID */
    function cerrar(id) {
      const modal = document.getElementById(id);
      if (!modal) return;
      modal.hidden = true;
      document.body.style.overflow = '';
    }

    /** Cierra todos los modales abiertos */
    function cerrarTodos() {
      document.querySelectorAll('.modal:not([hidden])').forEach(m => {
        m.hidden = true;
      });
      document.body.style.overflow = '';
    }

    /** Inicializa los listeners globales de cierre */
    function init() {
      /* Cerrar al hacer clic en el backdrop o botón con data-close-modal */
      document.addEventListener('click', (e) => {
        if (e.target.hasAttribute('data-close-modal')) {
          cerrarTodos();
        }
      });

      /* Cerrar con Escape */
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') cerrarTodos();
      });
    }

    return { abrir, cerrar, cerrarTodos, init };
  })();


  /* ─────────────────────────────────────────────────────────
     4. CONFIRMACIÓN — Modal genérico de confirmación
  ───────────────────────────────────────────────────────── */
  const Confirm = (() => {
    let _resolve = null;

    /**
     * Muestra el modal de confirmación.
     * @param {string} mensaje
     * @param {string} titulo
     * @returns {Promise<boolean>}
     */
    function mostrar(mensaje, titulo = '¿Confirmar?') {
      return new Promise((resolve) => {
        _resolve = resolve;

        const elTitulo  = document.getElementById('modal-confirm-titulo');
        const elMensaje = document.getElementById('modal-confirm-msg');
        const btnOk     = document.getElementById('modal-confirm-ok');
        const btnCancel = document.getElementById('modal-confirm-cancel');

        if (elTitulo)  elTitulo.textContent  = titulo;
        if (elMensaje) elMensaje.textContent = mensaje;

        /* Listeners de un solo uso */
        const onOk = () => { limpiar(); resolve(true);  Modal.cerrar('modal-confirm'); };
        const onNo = () => { limpiar(); resolve(false); Modal.cerrar('modal-confirm'); };

        function limpiar() {
          btnOk?.removeEventListener('click', onOk);
          btnCancel?.removeEventListener('click', onNo);
        }

        btnOk?.addEventListener('click', onOk,     { once: true });
        btnCancel?.addEventListener('click', onNo, { once: true });

        Modal.abrir('modal-confirm');
      });
    }

    return { mostrar };
  })();


  /* ─────────────────────────────────────────────────────────
     5. FORMATEO — Fechas, horas y números
  ───────────────────────────────────────────────────────── */
  const Fmt = (() => {

    /** Formatea precio usando la config del negocio */
    function precio(num) {
      return DB.Config.formatearPrecio(num);
    }

    /** "14:32" — hora en formato 12h o 24h */
    function hora(isoString) {
      const d = isoString ? new Date(isoString) : new Date();
      return d.toLocaleTimeString('es-MX', {
        hour:   '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }

    /** "Lunes 25 de abril" */
    function fechaLarga(isoString) {
      const d = isoString ? new Date(isoString) : new Date();
      return d.toLocaleDateString('es-MX', {
        weekday: 'long',
        day:     'numeric',
        month:   'long',
      });
    }

    /** "25/04/2024" */
    function fechaCorta(isoString) {
      const d = isoString ? new Date(isoString) : new Date();
      return d.toLocaleDateString('es-MX', {
        day:   '2-digit',
        month: '2-digit',
        year:  'numeric',
      });
    }

    /** "25/04 14:32" */
    function fechaHora(isoString) {
      return `${fechaCorta(isoString)} ${hora(isoString)}`;
    }

    /** "hace 5 min", "hace 2 horas", "ayer" */
    function relativa(isoString) {
      const ahora = Date.now();
      const ts    = new Date(isoString).getTime();
      const diff  = Math.floor((ahora - ts) / 1000); /* segundos */

      if (diff < 60)   return 'hace un momento';
      if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
      if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
      return 'ayer';
    }

    /** Porcentaje con 1 decimal: "38.5%" */
    function porcentaje(num) {
      return `${(num || 0).toFixed(1)}%`;
    }

    /** Número con separador de miles: "1,240" */
    function numero(num) {
      return new Intl.NumberFormat('es-MX').format(Math.round(num || 0));
    }

    /** "YYYY-MM-DD" de hoy en hora LOCAL para inputs[type=date] */
    function hoyISO() {
      const d  = new Date();
      const y  = d.getFullYear();
      const m  = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${dd}`;
    }

    return { precio, hora, fechaLarga, fechaCorta, fechaHora, relativa, porcentaje, numero, hoyISO };
  })();


  /* ─────────────────────────────────────────────────────────
     6. DOM — Helpers de selección y manipulación
  ───────────────────────────────────────────────────────── */
  const DOM = (() => {

    /** Shortcut de querySelector */
    const q  = (sel, ctx = document) => ctx.querySelector(sel);

    /** Shortcut de querySelectorAll → Array */
    const qq = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

    /** Establece texto de un elemento por ID */
    function texto(id, valor) {
      const el = document.getElementById(id);
      if (el) el.textContent = valor;
    }

    /** Muestra u oculta un elemento por ID */
    function mostrar(id, visible = true) {
      const el = document.getElementById(id);
      if (el) el.hidden = !visible;
    }

    /** Alterna clase activa en un grupo de botones tab */
    function activarTab(contenedor, btnActivo, claseActiva = 'reporte-tab--active') {
      qq(`.${claseActiva}`, contenedor).forEach(b => {
        b.classList.remove(claseActiva);
        b.setAttribute('aria-selected', 'false');
      });
      btnActivo.classList.add(claseActiva);
      btnActivo.setAttribute('aria-selected', 'true');
    }

    /**
     * Limpia y rellena una lista <ul> con items generados.
     * @param {string} listaId
     * @param {Array}  datos
     * @param {Function} renderItem — (dato) => string HTML
     * @param {string} emptyId — ID del elemento de estado vacío
     */
    function renderLista(listaId, datos, renderItem, emptyId = null) {
      const lista = document.getElementById(listaId);
      if (!lista) return;

      lista.innerHTML = datos.map(renderItem).join('');

      if (emptyId) {
        mostrar(emptyId, datos.length === 0);
      }
    }

    /**
     * Anima un elemento con la clase CSS 'anim-pop'
     * útil para feedback al agregar al carrito.
     */
    function pop(el) {
      if (!el) return;
      el.classList.remove('anim-pop');
      /* Forzar reflow para reiniciar animación */
      void el.offsetWidth;
      el.classList.add('anim-pop');
    }

    /**
     * Crea un elemento HTML desde un string.
     * @returns {HTMLElement}
     */
    function crear(html) {
      const div = document.createElement('div');
      div.innerHTML = html.trim();
      return div.firstChild;
    }

    return { q, qq, texto, mostrar, activarTab, renderLista, pop, crear };
  })();


  /* ─────────────────────────────────────────────────────────
     7. VALIDACIÓN — Helpers de formularios
  ───────────────────────────────────────────────────────── */
  const Val = (() => {

    /** Marca un input como inválido y muestra mensaje */
    function marcarError(inputId, mensaje) {
      const input = document.getElementById(inputId);
      if (!input) return;
      input.classList.add('form-input--error');
      input.setAttribute('aria-invalid', 'true');

      /* Insertar mensaje de error si no existe */
      let msgEl = input.parentElement.querySelector('.form-error');
      if (!msgEl) {
        msgEl = document.createElement('span');
        msgEl.className = 'form-error';
        msgEl.setAttribute('role', 'alert');
        input.parentElement.appendChild(msgEl);
      }
      msgEl.textContent = mensaje;

      input.addEventListener('input', () => limpiarError(inputId), { once: true });
    }

    /** Limpia el estado de error de un input */
    function limpiarError(inputId) {
      const input = document.getElementById(inputId);
      if (!input) return;
      input.classList.remove('form-input--error');
      input.removeAttribute('aria-invalid');
      const msgEl = input.parentElement.querySelector('.form-error');
      if (msgEl) msgEl.remove();
    }

    /** Limpia todos los errores de un formulario */
    function limpiarTodos(contenedor) {
      DOM.qq('.form-input--error', contenedor).forEach(el => {
        el.classList.remove('form-input--error');
        el.removeAttribute('aria-invalid');
      });
      DOM.qq('.form-error', contenedor).forEach(el => el.remove());
    }

    /** Valida que un string no esté vacío */
    function requerido(valor) {
      return valor !== null && valor !== undefined && String(valor).trim() !== '';
    }

    /** Valida que sea número positivo */
    function numPositivo(valor) {
      return !isNaN(parseFloat(valor)) && parseFloat(valor) >= 0;
    }

    return { marcarError, limpiarError, limpiarTodos, requerido, numPositivo };
  })();


  /* ─────────────────────────────────────────────────────────
     8. INVENTARIO — Alertas de stock bajo
  ───────────────────────────────────────────────────────── */
  const Stock = (() => {

    /**
     * Revisa todos los productos y retorna los que tienen
     * stock bajo o agotado.
     * @returns {{ agotados: [], bajos: [] }}
     */
    function revisarAlertas() {
      const productos = DB.Productos.activos();
      const agotados  = [];
      const bajos     = [];

      productos.forEach(p => {
        /* Solo revisar si el producto tiene control de stock activo */
        if (p.stock === undefined || p.stock === null) return;

        if (p.stock <= 0) {
          agotados.push(p);
        } else if (p.stockMinimo > 0 && p.stock <= p.stockMinimo) {
          bajos.push(p);
        }
      });

      return { agotados, bajos };
    }

    /**
     * Muestra toasts de alerta para productos con stock bajo.
     * Se llama después de cada venta.
     */
    function notificarSiBajo(productoId) {
      const prod = DB.Productos.porId(productoId);
      if (!prod || prod.stock === undefined || prod.stock === null) return;

      if (prod.stock <= 0) {
        Toast.alerta(`⚠️ "${prod.nombre}" se agotó`, 5000);
        Canal.emitir('stock:bajo', { producto: prod });
      } else if (prod.stockMinimo > 0 && prod.stock <= prod.stockMinimo) {
        Toast.alerta(`📦 "${prod.nombre}" tiene stock bajo (${prod.stock} restantes)`, 4000);
        Canal.emitir('stock:bajo', { producto: prod });
      }
    }

    /**
     * Retorna el nivel de stock como string para mostrar en UI.
     * @returns {'ok'|'bajo'|'agotado'|'sin-control'}
     */
    function nivel(producto) {
      if (producto.stock === undefined || producto.stock === null) return 'sin-control';
      if (producto.stock <= 0) return 'agotado';
      if (producto.stockMinimo > 0 && producto.stock <= producto.stockMinimo) return 'bajo';
      return 'ok';
    }

    /**
     * Badge HTML de stock para mostrar en listas de productos.
     */
    function badge(producto) {
      const niv = nivel(producto);
      if (niv === 'sin-control') return '';

      const clases = {
        ok:      'stock-badge--ok',
        bajo:    'stock-badge--bajo',
        agotado: 'stock-badge--agotado',
      };
      const textos = {
        ok:      `${producto.stock} uds`,
        bajo:    `⚠️ ${producto.stock} uds`,
        agotado: '❌ Agotado',
      };

      return `<span class="stock-badge ${clases[niv]}">${textos[niv]}</span>`;
    }

    return { revisarAlertas, notificarSiBajo, nivel, badge };
  })();


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN GLOBAL
  ───────────────────────────────────────────────────────── */
  function init() {
    Canal.init();
    Modal.init();
  }


  /* ─────────────────────────────────────────────────────────
     API PÚBLICA
  ───────────────────────────────────────────────────────── */
  return {
    init,
    Canal,
    Toast,
    Modal,
    Confirm,
    Fmt,
    DOM,
    Val,
    Stock,
  };

})();

window.Utils = Utils;
