/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — router.js
   Controla qué vista se muestra según el hash de la URL.

   Rutas disponibles:
     #ventas      → Vista de cobro (cajera)
     #cobro       → Carrito / confirmar venta
     #productos   → Catálogo de productos
     #mandado     → Registro de gastos
     #reportes    → Historial y KPIs
     #config      → Configuración
     #dashboard   → Dashboard del dueño (pestaña separada)

   Flujo:
     URL cambia → Router detecta hash → muestra vista correcta
     → oculta las demás → actualiza tabbar → llama onEnter del módulo
═══════════════════════════════════════════════════════════ */

const Router = (() => {

  /* ─────────────────────────────────────────────────────────
     CONFIGURACIÓN DE RUTAS
     Cada ruta define:
       viewId   — ID del <section> a mostrar
       tabBtn   — selector del botón del tabbar a activar (opcional)
       titulo   — texto del topbar
       onEnter  — función a llamar al entrar a la vista (opcional)
       modo     — 'cajera' | 'dashboard' (qué app wrapper mostrar)
  ───────────────────────────────────────────────────────── */
  const RUTAS = {
    'ventas': {
      viewId:  'view-ventas',
      tabBtn:  '[data-navigate="ventas"]',
      titulo:  'Ventas',
      modo:    'cajera',
      onEnter: () => typeof VentasModule !== 'undefined' && VentasModule.init(),
    },
    'cobro': {
      viewId:  'view-cobro',
      tabBtn:  null,
      titulo:  'Cobrar',
      modo:    'cajera',
      onEnter: () => typeof VentasModule !== 'undefined' && VentasModule.renderCobro(),
    },
    'productos': {
      viewId:  'view-productos',
      tabBtn:  '[data-navigate="productos"]',
      titulo:  'Productos',
      modo:    'cajera',
      onEnter: () => typeof ProductosModule !== 'undefined' && ProductosModule.init(),
    },
    'mandado': {
      viewId:  'view-mandado',
      tabBtn:  '[data-navigate="mandado"]',
      titulo:  'El Mandado',
      modo:    'cajera',
      onEnter: () => typeof MandadoModule !== 'undefined' && MandadoModule.init(),
    },
    'reportes': {
      viewId:  'view-reportes',
      tabBtn:  '[data-navigate="reportes"]',
      titulo:  'Historial',
      modo:    'cajera',
      onEnter: () => typeof ReportesModule !== 'undefined' && ReportesModule.init(),
    },
    'config': {
      viewId:  'view-config',
      tabBtn:  null,
      titulo:  'Configuración',
      modo:    'cajera',
      onEnter: () => typeof ConfigModule !== 'undefined' && ConfigModule.init(),
    },
    'dashboard': {
      viewId:  null,         /* El dashboard maneja su propio DOM */
      tabBtn:  null,
      titulo:  'Dashboard',
      modo:    'dashboard',
      onEnter: () => typeof DashboardModule !== 'undefined' && DashboardModule.init(),
    },
  };

  /* Ruta por defecto si el hash no coincide con ninguna */
  const RUTA_DEFAULT = 'ventas';

  /* Vista activa actualmente */
  let _rutaActual = null;


  /* ─────────────────────────────────────────────────────────
     NÚCLEO DEL ROUTER
  ───────────────────────────────────────────────────────── */

  /** Lee el hash actual y navega a la ruta correspondiente */
  function _resolverHash() {
    const hash = window.location.hash.replace('#', '').trim().toLowerCase();
    const ruta = RUTAS[hash] ? hash : RUTA_DEFAULT;
    _navegar(ruta);
  }

  /**
   * Muestra la vista de la ruta indicada y oculta las demás.
   * @param {string} ruta — clave en RUTAS
   */
  function _navegar(ruta) {
    const config = RUTAS[ruta];
    if (!config) return;

    /* Evitar navegar a la misma vista (excepto dashboard que siempre reinicia) */
    if (_rutaActual === ruta && ruta !== 'dashboard') return;
    _rutaActual = ruta;

    /* 1. Cambiar el modo de la app (cajera vs dashboard) */
    _cambiarModo(config.modo);

    /* 2. Si es modo cajera, manejar vistas internas */
    if (config.modo === 'cajera') {
      _mostrarVista(config.viewId);
      _actualizarTabbar(config.tabBtn);
      _actualizarTitulo(config.titulo);
      _actualizarFAB(ruta);
    }

    /* 3. Ejecutar el callback onEnter del módulo */
    if (typeof config.onEnter === 'function') {
      try {
        config.onEnter();
      } catch (e) {
        console.error(`[Router] Error en onEnter de "${ruta}":`, e);
      }
    }

    /* 4. Actualizar el hash sin disparar otro evento hashchange */
    if (window.location.hash !== `#${ruta}`) {
      history.replaceState(null, '', `#${ruta}`);
    }
  }

  /** Alterna entre el wrapper de cajera y el de dashboard */
  function _cambiarModo(modo) {
    const appCajera    = document.getElementById('app-cajera');
    const appDashboard = document.getElementById('app-dashboard');

    if (modo === 'dashboard') {
      if (appCajera)    appCajera.hidden    = true;
      if (appDashboard) appDashboard.hidden = false;
    } else {
      if (appCajera)    appCajera.hidden    = false;
      if (appDashboard) appDashboard.hidden = true;
    }
  }

  /** Muestra la sección con el viewId dado y oculta las demás */
  function _mostrarVista(viewId) {
    const todasLasVistas = document.querySelectorAll('.view[data-view]');
    todasLasVistas.forEach(v => { v.hidden = true; });

    if (viewId) {
      const vista = document.getElementById(viewId);
      if (vista) {
        vista.hidden = false;
        /* Scroll al top al cambiar de vista */
        const contenedor = document.getElementById('view-container');
        if (contenedor) contenedor.scrollTop = 0;
      }
    }
  }

  /** Actualiza el estado activo del tabbar */
  function _actualizarTabbar(selectorBtn) {
    const tabBtns = document.querySelectorAll('.tabbar__btn');
    tabBtns.forEach(b => {
      b.classList.remove('tabbar__btn--active');
      b.removeAttribute('aria-current');
    });

    if (selectorBtn) {
      const btnActivo = document.querySelector(selectorBtn);
      if (btnActivo) {
        btnActivo.classList.add('tabbar__btn--active');
        btnActivo.setAttribute('aria-current', 'page');
      }
    }
  }

  /** Actualiza el título del topbar */
  function _actualizarTitulo(titulo) {
    const el = document.getElementById('topbar-title');
    if (el) el.textContent = titulo;
  }

  /**
   * Muestra u oculta el FAB de corte según la vista.
   * El FAB se oculta en la vista de cobro para no estorbar.
   */
  function _actualizarFAB(ruta) {
    const fab = document.getElementById('btn-corte-flotante');
    if (!fab) return;
    /* Ocultar FAB solo en cobro */
    fab.hidden = (ruta === 'cobro');
  }


  /* ─────────────────────────────────────────────────────────
     API PÚBLICA
  ───────────────────────────────────────────────────────── */

  /**
   * Navega programáticamente a una ruta.
   * Usado desde botones con data-navigate y desde JS.
   * @param {string} ruta — clave de ruta o hash sin '#'
   */
  function ir(ruta) {
    const rutaNorm = (ruta || '').toLowerCase().trim();
    if (RUTAS[rutaNorm]) {
      history.pushState(null, '', `#${rutaNorm}`);
      _navegar(rutaNorm);
    }
  }

  /** Retorna la ruta activa actual */
  function actual() {
    return _rutaActual;
  }

  /** Retorna true si la ruta activa es la indicada */
  function estaEn(ruta) {
    return _rutaActual === ruta;
  }

  /**
   * Inicializa el router:
   *   - Escucha cambios de hash
   *   - Delega clicks de data-navigate
   *   - Resuelve la ruta inicial
   */
  function init() {
    /* Escuchar cambios de hash (botón atrás/adelante del navegador) */
    window.addEventListener('hashchange', _resolverHash);

    /* Delegación de eventos: cualquier [data-navigate] en el DOM */
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-navigate]');
      if (!btn) return;
      const destino = btn.getAttribute('data-navigate');
      if (destino) {
        e.preventDefault();
        ir(destino);
      }
    });

    /* Resolver la ruta al cargar la página */
    _resolverHash();
  }

  return { init, ir, actual, estaEn };

})();

window.Router = Router;
