/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — app.js
   Punto de entrada principal. Se carga al último.

   Responsabilidades:
     1. Inicializar todos los módulos en orden
     2. Ocultar el splash
     3. Registrar eventos globales (FAB, config, backup, etc.)
     4. Escuchar el BroadcastChannel para actualizar UI
═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  /* ─────────────────────────────────────────────────────────
     ARRANQUE — DOMContentLoaded
  ───────────────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {

    /* 1. Base de datos */
    DB.init();

    /* 2. Utilidades (BroadcastChannel + modales globales) */
    Utils.init();

    /* 3. Router (navegación entre vistas) */
    Router.init();

    /* 4. Eventos globales de la app */
    _initEventosGlobales();

    /* 5. Cargar configuración guardada en los inputs */
    _cargarConfigEnFormulario();

    /* 6. Escuchar canal de comunicación entre pestañas */
    _initCanalEscucha();

    /* 7. Sidebar toggle (solo desktop) */
    _initSidebarToggle();

    /* 8. Emoji Picker */
    if (typeof EmojiPicker !== 'undefined') EmojiPicker.init();

    /* 9. Service Worker — offline PWA */
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js')
        .then(() => console.info('[SW] Registrado ✅'))
        .catch(e => console.warn('[SW] Error:', e));
    }

    /* 10. Ocultar splash */
    _ocultarSplash();

  });


  /* ─────────────────────────────────────────────────────────
     SIDEBAR TOGGLE — Solo desktop (≥ 1024px)
  ───────────────────────────────────────────────────────── */
  function _initSidebarToggle() {
    const btn = document.getElementById('sidebar-toggle');
    const app = document.getElementById('app-cajera');
    if (!btn || !app) return;

    /* Restaurar estado guardado */
    const expandido = localStorage.getItem('vf_sidebar') === 'expandido';
    if (expandido) app.classList.add('sidebar-expandido');

    btn.addEventListener('click', () => {
      const abierto = app.classList.toggle('sidebar-expandido');
      localStorage.setItem('vf_sidebar', abierto ? 'expandido' : 'colapsado');
      btn.setAttribute('title', abierto ? 'Colapsar menú' : 'Expandir menú');
      btn.setAttribute('aria-label', abierto ? 'Colapsar menú' : 'Expandir menú');
    });
  }


  /* ─────────────────────────────────────────────────────────
     SPLASH
  ───────────────────────────────────────────────────────── */
  function _ocultarSplash() {
    /* Mínimo 800ms para que no parpadee en dispositivos rápidos */
    setTimeout(() => {
      const splash = document.getElementById('splash');
      if (!splash) return;
      splash.classList.add('splash--oculto');
      splash.addEventListener('transitionend', () => {
        splash.hidden = true;
      }, { once: true });
    }, 800);
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS GLOBALES
  ───────────────────────────────────────────────────────── */
  function _initEventosGlobales() {

    /* ── FAB: Corte de caja ─────────────────────────────── */
    const btnCorte = document.getElementById('btn-corte-flotante');
    btnCorte?.addEventListener('click', () => {
      /* Inicializar el módulo de corte y abrir modal */
      if (typeof CorteModule !== 'undefined') CorteModule.abrir();
      else Utils.Modal.abrir('modal-corte');
    });

    /* ── Config: Botón guardar ─────────────────────────── */
    const btnGuardarCfg = document.getElementById('btn-guardar-config');
    btnGuardarCfg?.addEventListener('click', _guardarConfig);

    /* ── Config: Exportar backup ────────────────────────── */
    const btnExportar = document.getElementById('btn-exportar');
    btnExportar?.addEventListener('click', () => {
      DB.Backup.exportar();
      Utils.Toast.ok('Backup exportado correctamente');
    });

    /* ── Config: Importar backup ────────────────────────── */
    const inputImportar = document.getElementById('input-importar');
    inputImportar?.addEventListener('change', async (e) => {
      const archivo = e.target.files?.[0];
      if (!archivo) return;

      const ok = await Utils.Confirm.mostrar(
        '¿Quieres importar este backup? Los datos actuales serán reemplazados.',
        'Importar backup'
      );

      if (!ok) {
        inputImportar.value = '';
        return;
      }

      try {
        await DB.Backup.importar(archivo);
        Utils.Toast.ok('Backup importado. Recargando...');
        setTimeout(() => window.location.reload(), 1200);
      } catch (err) {
        Utils.Toast.error(err.message || 'No se pudo importar el archivo.');
      } finally {
        inputImportar.value = '';
      }
    });

    /* ── Config: Borrar todos los datos ─────────────────── */
    const btnLimpiar = document.getElementById('btn-limpiar-datos');
    btnLimpiar?.addEventListener('click', async () => {
      const ok = await Utils.Confirm.mostrar(
        '¿Borrar TODOS los datos? Esta acción no se puede deshacer.',
        '⚠️ Zona de peligro'
      );
      if (!ok) return;

      /* Segunda confirmación por seguridad */
      const ok2 = await Utils.Confirm.mostrar(
        'Última oportunidad. ¿Confirmas el borrado total?',
        'Confirmar borrado'
      );
      if (!ok2) return;

      DB.Reset.todo();
      Utils.Toast.ok('Datos eliminados. Recargando...');
      setTimeout(() => window.location.reload(), 1200);
    });

    /* ── Config: Selector de período de corte ───────────── */
    const selectPeriodo = document.getElementById('config-periodo-corte');
    selectPeriodo?.addEventListener('change', (e) => {
      DB.Config.guardar({ periodoCorte: e.target.value });
    });

    /* ── Config: Hora de corte ──────────────────────────── */
    const inputHoraCorte = document.getElementById('config-hora-corte');
    inputHoraCorte?.addEventListener('change', (e) => {
      DB.Config.guardar({ horaCorte: e.target.value });
    });

    /* ── Corte: selector de período personalizado ───────── */
    const selectCorte = document.getElementById('corte-tipo');
    selectCorte?.addEventListener('change', (e) => {
      const rangoCustom = document.getElementById('corte-rango-custom');
      if (rangoCustom) {
        rangoCustom.hidden = e.target.value !== 'personalizado';
      }
    });

    /* ── Corte: generar ─────────────────────────────────── */
    const btnGenerarCorte = document.getElementById('btn-generar-corte');
    btnGenerarCorte?.addEventListener('click', () => {
      if (typeof CorteModule !== 'undefined') CorteModule.generar();
    });

    /* ── Corte: imprimir ────────────────────────────────── */
    const btnImprimirCorte = document.getElementById('btn-imprimir-corte');
    btnImprimirCorte?.addEventListener('click', () => {
      if (typeof CorteModule !== 'undefined') CorteModule.imprimir();
      else window.print();
    });

    /* ── Corte: WhatsApp ─────────────────────────────────── */
    const btnWaCorte = document.getElementById('btn-whatsapp-corte');
    btnWaCorte?.addEventListener('click', () => {
      if (typeof CorteModule !== 'undefined') CorteModule.enviarWhatsApp();
    });

  }


  /* ─────────────────────────────────────────────────────────
     CONFIGURACIÓN — Cargar en formulario y guardar
  ───────────────────────────────────────────────────────── */
  function _cargarConfigEnFormulario() {
    const cfg = DB.Config.obtener();

    _setInput('config-nombre',        cfg.nombre    || '');
    _setInput('config-moneda',        cfg.moneda    || 'MXN');
    _setInput('config-telefono',      cfg.telefono  || '');
    _setInput('config-periodo-corte', cfg.periodoCorte || 'dia');
    _setInput('config-ancho-ticket',  cfg.anchoTicket  || '80mm');

    /* Actualizar nombre en el topbar si existe */
    if (cfg.nombre) {
      const topbarBrand = document.querySelector('.topbar__brand');
      if (topbarBrand && cfg.nombre) {
        /* Solo actualiza el tooltip, no el logo */
        topbarBrand.setAttribute('title', cfg.nombre);
      }
    }
  }

  function _guardarConfig() {
    const nombre      = document.getElementById('config-nombre')?.value.trim();
    const moneda      = document.getElementById('config-moneda')?.value;
    const telefono    = document.getElementById('config-telefono')?.value.trim();
    const anchoTicket = document.getElementById('config-ancho-ticket')?.value || '80mm';

    if (!nombre) {
      Utils.Val.marcarError('config-nombre', 'El nombre del negocio es requerido');
      return;
    }

    DB.Config.guardar({ nombre, moneda, telefono, anchoTicket });
    Utils.Toast.ok('Configuración guardada ✅');

    /* Notificar al dashboard si está abierto */
    Utils.Canal.emitir('config:cambio', { nombre, moneda });
  }

  function _setInput(id, valor) {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = valor;
  }


  /* ─────────────────────────────────────────────────────────
     CANAL — Escucha de eventos entre pestañas
     (Aquí la app cajera reacciona a mensajes del canal)
  ───────────────────────────────────────────────────────── */
  function _initCanalEscucha() {

    /* Si la cajera recibe una alerta de stock bajo, mostrar toast */
    Utils.Canal.escuchar('stock:bajo', ({ producto }) => {
      if (!producto) return;
      /* El toast ya se mostró en la pestaña que vendió,
         este es para si hay múltiples ventanas de cajera */
    });

    /* Si se resetea la DB desde otra pestaña, recargar */
    Utils.Canal.escuchar('db:reset', () => {
      Utils.Toast.alerta('Los datos fueron reiniciados. Recargando...');
      setTimeout(() => window.location.reload(), 1500);
    });

  }

})();
