/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — reportes.js
   Historial de ventas, KPIs y métricas por período.

   Responsabilidades:
     - Renderizar KPIs (ventas, costos, ganancia, margen)
     - Renderizar top productos del período
     - Renderizar historial de ventas con detalle
     - Cambiar período (hoy / semana / mes)
     - Mostrar insight en lenguaje natural
     - Actualizar al recibir 'venta:nueva' por canal
═══════════════════════════════════════════════════════════ */

const ReportesModule = (() => {
  'use strict';

  /* ─────────────────────────────────────────────────────────
     ESTADO
  ───────────────────────────────────────────────────────── */
  let _periodo      = 'hoy';   /* 'hoy' | 'semana' | 'mes' */
  let _inicializado = false;


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN
  ───────────────────────────────────────────────────────── */
  function init() {
    if (!_inicializado) {
      _bindEventos();
      _inicializado = true;
    }
    renderTodo();
  }


  /* ─────────────────────────────────────────────────────────
     RENDER PRINCIPAL
  ───────────────────────────────────────────────────────── */
  function renderTodo() {
    const { ventas, gastos } = _obtenerDatos(_periodo);
    const metricas           = DB.Reportes.calcular(ventas, gastos);
    const topProds           = DB.Reportes.topProductos(ventas, 5);

    _renderKPIs(metricas);
    _renderInsight();
    _renderTopProductos(topProds);
    _renderHistorial(ventas);
  }


  /* ─────────────────────────────────────────────────────────
     KPIs
  ───────────────────────────────────────────────────────── */
  function _renderKPIs(m) {
    Utils.DOM.texto('kpi-ventas',   Utils.Fmt.precio(m.totalVentas));
    Utils.DOM.texto('kpi-ganancia', Utils.Fmt.precio(m.totalUtilidad));
    Utils.DOM.texto('kpi-margen',   Utils.Fmt.porcentaje(m.margen));

    /* Costos: mostrar mandado si existe, si no el costo de ventas */
    const hayMandado = m.totalMandado > 0;
    Utils.DOM.texto('kpi-costos',
      Utils.Fmt.precio(hayMandado ? m.totalMandado : m.totalCostos)
    );

    /* Actualizar label de costos */
    const lblCostos = document.querySelector('.kpi-card--costos .kpi-card__label');
    if (lblCostos) {
      lblCostos.textContent = hayMandado ? 'Mandado' : 'Costos';
    }

    /* Color del margen — solo aplica sobre ventas, nunca rojo por mandado */
    const elMargen = document.getElementById('kpi-margen');
    if (elMargen) {
      elMargen.className = 'kpi-card__value ' + (
        m.margen >= 30 ? 'kpi-valor--bueno'  :
        m.margen >= 15 ? 'kpi-valor--regular' :
        m.margen > 0   ? 'kpi-valor--bajo'    :
                         ''  /* sin ventas = sin color */
      );
    }

    /* Animar los números con efecto de conteo */
    _animarNumero('kpi-ventas',   m.totalVentas);
    _animarNumero('kpi-ganancia', m.totalUtilidad);

    /* Panel de balance de caja si hay mandado */
    _actualizarBalanceReporte(m);
  }

  function _actualizarBalanceReporte(m) {
    let panel = document.getElementById('reporte-balance-caja');
    if (m.totalMandado <= 0) {
      if (panel) panel.hidden = true;
      return;
    }
    if (!panel) {
      panel = document.createElement('div');
      panel.id        = 'reporte-balance-caja';
      panel.className = 'reporte-balance-caja';
      const kpiGrid = document.getElementById('kpi-grid');
      kpiGrid?.parentElement?.insertBefore(panel, kpiGrid.nextSibling);
    }
    panel.hidden = false;
    const pos = m.balanceCaja >= 0;
    panel.innerHTML = `
      <div class="balance-caja-row">
        <span>${pos ? '✅' : '📦'} Balance del período
          <small style="color:var(--color-text-muted)">(ventas − mandado)</small>
        </span>
        <strong style="color:${pos ? 'var(--color-success)' : 'var(--color-warning)'}">
          ${pos ? '+' : ''}${Utils.Fmt.precio(m.balanceCaja)}
        </strong>
      </div>
      ${!pos ? `<p class="balance-caja-nota">
        📦 Invertiste más de lo que vendiste — normal en días de surtido.
        Tu ganancia por lo que sí vendiste fue <strong>${Utils.Fmt.precio(m.totalUtilidad)}</strong>.
      </p>` : ''}
    `;
  }


  /* ─────────────────────────────────────────────────────────
     INSIGHT EN LENGUAJE NATURAL
  ───────────────────────────────────────────────────────── */
  function _renderInsight() {
    const texto = DB.Reportes.generarInsight();
    const el    = document.getElementById('insight-texto');
    if (el) {
      el.textContent = texto;
      /* Animación suave al cambiar */
      el.style.opacity = '0';
      requestAnimationFrame(() => {
        el.style.transition = 'opacity 300ms ease';
        el.style.opacity    = '1';
      });
    }
  }


  /* ─────────────────────────────────────────────────────────
     TOP PRODUCTOS
  ───────────────────────────────────────────────────────── */
  function _renderTopProductos(top) {
    const lista = document.getElementById('top-productos');
    if (!lista) return;

    if (top.length === 0) {
      lista.innerHTML = `
        <li class="empty-state empty-state--inline">
          <span class="empty-state__msg">Sin ventas en este período</span>
        </li>`;
      return;
    }

    const medallas = ['🥇', '🥈', '🥉', '4°', '5°'];

    lista.innerHTML = top.map((p, i) => `
      <li class="top-item">
        <span class="top-item__rank top-item__rank--${i + 1}">
          ${medallas[i] || `${i + 1}°`}
        </span>
        <span class="top-item__emoji">${p.emoji || '📦'}</span>
        <div class="top-item__info">
          <span class="top-item__nombre">${_esc(p.nombre)}</span>
          <span class="top-item__ventas">
            ${DB.Productos.formatearCantidad(p.cantidad, p.unidad || 'pza')} vendidas
          </span>
        </div>
        <div class="top-item__nums">
          <span class="top-item__total">${Utils.Fmt.precio(p.total)}</span>
          <span class="top-item__utilidad">+${Utils.Fmt.precio(p.utilidad)}</span>
        </div>
      </li>
    `).join('');
  }


  /* ─────────────────────────────────────────────────────────
     HISTORIAL DE VENTAS
  ───────────────────────────────────────────────────────── */
  function _renderHistorial(ventas) {
    const lista = document.getElementById('historial-ventas');
    if (!lista) return;

    if (ventas.length === 0) {
      lista.innerHTML = `
        <li class="empty-state empty-state--inline">
          <span class="empty-state__msg">Sin ventas en este período</span>
        </li>`;
      return;
    }

    lista.innerHTML = ventas.map(v => `
      <li class="lista-item lista-item--venta" data-venta-id="${v.id}">

        <div class="lista-item__info">
          <span class="lista-item__nombre">
            ${_resumenItems(v.items)}
          </span>
          <span class="lista-item__detalle">
            ${Utils.Fmt.hora(v.fecha)} ·
            ${v.items.length} ${v.items.length === 1 ? 'producto' : 'productos'} ·
            <span class="text-success">+${Utils.Fmt.precio(v.utilidad)}</span> ganancia
          </span>
        </div>

        <div class="lista-item__derecha">
          <span class="lista-item__precio">${Utils.Fmt.precio(v.total)}</span>
          <span class="lista-item__margen">${Utils.Fmt.porcentaje(v.margen)}</span>
        </div>

        <div class="lista-item__acciones">
          <button
            class="lista-item__btn"
            data-accion="ver-detalle"
            data-id="${v.id}"
            aria-label="Ver detalle de venta"
            title="Ver detalle"
          >👁️</button>
        </div>

      </li>
    `).join('');

    /* Bind de ver detalle */
    lista.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-accion="ver-detalle"]');
      if (!btn) return;
      _mostrarDetalleVenta(btn.dataset.id);
    }, { once: false });
  }


  /* ─────────────────────────────────────────────────────────
     DETALLE DE VENTA — Toast expandido
  ───────────────────────────────────────────────────────── */
  function _mostrarDetalleVenta(ventaId) {
    const venta = DB.Ventas.porId(ventaId);
    if (!venta) return;

    const items = venta.items.map(i =>
      `${i.emoji || '•'} ${i.nombre}: ${i.cantidad} x ${Utils.Fmt.precio(i.precio)}`
    ).join('\n');

    /* Usar un alert mejorado — en Fase 2 esto será un modal propio */
    const resumen = [
      `📋 Detalle de venta`,
      `🕐 ${Utils.Fmt.fechaHora(venta.fecha)}`,
      ``,
      items,
      ``,
      `💰 Total: ${Utils.Fmt.precio(venta.total)}`,
      `📈 Ganancia: ${Utils.Fmt.precio(venta.utilidad)}`,
    ].join('\n');

    alert(resumen);
  }


  /* ─────────────────────────────────────────────────────────
     CAMBIO DE PERÍODO
  ───────────────────────────────────────────────────────── */
  function _cambiarPeriodo(nuevoPeriodo) {
    _periodo = nuevoPeriodo;

    /* Actualizar tabs */
    const tabs       = document.querySelectorAll('.reporte-tab');
    const tabActivo  = document.querySelector(`.reporte-tab[data-periodo="${nuevoPeriodo}"]`);
    tabs.forEach(t => {
      t.classList.remove('reporte-tab--active');
      t.setAttribute('aria-selected', 'false');
    });
    if (tabActivo) {
      tabActivo.classList.add('reporte-tab--active');
      tabActivo.setAttribute('aria-selected', 'true');
    }

    renderTodo();
  }


  /* ─────────────────────────────────────────────────────────
     OBTENER DATOS SEGÚN PERÍODO
  ───────────────────────────────────────────────────────── */
  function _obtenerDatos(periodo) {
    switch (periodo) {
      case 'semana':
        return {
          ventas: DB.Ventas.ultimosDias(7),
          gastos: DB.Gastos.ultimosDias(7),
        };
      case 'mes':
        return {
          ventas: DB.Ventas.ultimosDias(30),
          gastos: DB.Gastos.ultimosDias(30),
        };
      case 'hoy':
      default:
        return {
          ventas: DB.Ventas.delDia(),
          gastos: DB.Gastos.delDia(),
        };
    }
  }


  /* ─────────────────────────────────────────────────────────
     ANIMACIÓN DE NÚMEROS — Efecto conteo rápido
  ───────────────────────────────────────────────────────── */
  function _animarNumero(elId, valorFinal) {
    const el = document.getElementById(elId);
    if (!el || valorFinal === 0) return;

    const duracion  = 600; /* ms */
    const pasos     = 20;
    const intervalo = duracion / pasos;
    let paso        = 0;

    const timer = setInterval(() => {
      paso++;
      const progreso = paso / pasos;
      /* Easing out quad */
      const eased    = 1 - Math.pow(1 - progreso, 2);
      const valorActual = valorFinal * eased;
      el.textContent  = Utils.Fmt.precio(valorActual);

      if (paso >= pasos) {
        clearInterval(timer);
        el.textContent = Utils.Fmt.precio(valorFinal);
      }
    }, intervalo);
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS
  ───────────────────────────────────────────────────────── */
  function _bindEventos() {

    /* Tabs de período */
    const tabsContainer = document.querySelector('.reporte-tabs');
    tabsContainer?.addEventListener('click', (e) => {
      const tab = e.target.closest('.reporte-tab');
      if (!tab) return;
      const periodo = tab.dataset.periodo;
      if (periodo) _cambiarPeriodo(periodo);
    });

    /* Actualizar al recibir nueva venta desde canal */
    Utils.Canal.escuchar('venta:nueva', () => {
      if (Router.estaEn('reportes')) renderTodo();
    });

    /* Actualizar al recibir nuevo gasto */
    Utils.Canal.escuchar('gasto:nuevo', () => {
      if (Router.estaEn('reportes')) renderTodo();
    });
  }


  /* ─────────────────────────────────────────────────────────
     HELPERS
  ───────────────────────────────────────────────────────── */

  /** Genera un resumen corto de los items de una venta */
  function _resumenItems(items) {
    if (!items || items.length === 0) return 'Venta vacía';
    if (items.length === 1) {
      return `${items[0].emoji || '•'} ${items[0].nombre}`;
    }
    const primero = `${items[0].emoji || '•'} ${items[0].nombre}`;
    return `${primero} y ${items.length - 1} más`;
  }

  function _esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }


  /* ─────────────────────────────────────────────────────────
     API PÚBLICA
  ───────────────────────────────────────────────────────── */
  return {
    init,
    renderTodo,
  };

})();

window.ReportesModule = ReportesModule;
