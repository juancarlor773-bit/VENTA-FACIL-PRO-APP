/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — dashboard.js
   Dashboard en tiempo real para el dueño.

   Se activa cuando el hash es #dashboard.
   Se actualiza INSTANTÁNEAMENTE via BroadcastChannel
   cada vez que la cajera confirma una venta.

   Contenido:
     - KPIs grandes del día (ventas, ganancia, costos, ticket)
     - Gráfica de barras por hora (CSS puro, sin librerías)
     - Top productos del día
     - Últimas 8 ventas en tiempo real
     - Gráfica comparativa de los últimos 7 días
     - Insight en lenguaje natural
     - Alertas de stock bajo
═══════════════════════════════════════════════════════════ */

const DashboardModule = (() => {
  'use strict';

  /* ─────────────────────────────────────────────────────────
     ESTADO
  ───────────────────────────────────────────────────────── */
  let _inicializado = false;
  let _relojInterval = null;


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN
  ───────────────────────────────────────────────────────── */
  function init() {
    if (!_inicializado) {
      _bindEventos();
      _inicializado = true;
    }
    _actualizarFecha();
    _iniciarReloj();
    renderTodo();
  }


  /* ─────────────────────────────────────────────────────────
     RENDER COMPLETO
  ───────────────────────────────────────────────────────── */
  function renderTodo() {
    const ventasHoy  = DB.Ventas.delDia();
    const gastosHoy  = DB.Gastos.delDia();
    const metricas   = DB.Reportes.calcular(ventasHoy, gastosHoy);
    const top        = DB.Reportes.topProductos(ventasHoy, 5);
    const porDia     = DB.Reportes.porDia(7);
    const cfg        = DB.Config.obtener();

    /* Nombre del negocio en el header */
    Utils.DOM.texto('dash-nombre-negocio', cfg.nombre || 'Mi Negocio');

    _renderKPIs(metricas, ventasHoy, gastosHoy);
    _renderGraficaHoras(ventasHoy);
    _renderTopProductos(top);
    _renderUltimasVentas(ventasHoy);
    _renderGraficaSemana(porDia);
    _renderInsight();
    _renderAlertas();
  }


  /* ─────────────────────────────────────────────────────────
     KPIs GRANDES
  ───────────────────────────────────────────────────────── */
  function _renderKPIs(m, ventas, gastos) {
    const fmt = Utils.Fmt.precio;
    const pct = Utils.Fmt.porcentaje;

    /* Total vendido */
    _animarValor('dash-total-ventas', fmt(m.totalVentas));
    Utils.DOM.texto('dash-num-ventas',
      `${m.numVentas} ${m.numVentas === 1 ? 'venta' : 'ventas'} hoy`
    );

    /* Ganancia REAL de ventas — NUNCA mezcla con mandado */
    _animarValor('dash-ganancia', fmt(m.totalUtilidad));
    Utils.DOM.texto('dash-margen', `${pct(m.margen)} margen`);

    /* Mandado/Inversión — separado, con label correcto */
    const hayMandado = m.totalMandado > 0;
    _animarValor('dash-costos',
      hayMandado ? fmt(m.totalMandado) : fmt(m.totalCostos)
    );
    Utils.DOM.texto('dash-num-gastos',
      hayMandado ? 'Invertido en inventario' : `${gastos.length} compras hoy`
    );
    const lblCostos = document.querySelector('.dash-kpi--costos .dash-kpi__label');
    if (lblCostos) {
      lblCostos.textContent = hayMandado ? 'Mandado / Inversión' : 'En costos';
    }

    /* Ticket promedio */
    _animarValor('dash-ticket-prom', fmt(m.ticketPromedio));
    const ultima = ventas[0];
    Utils.DOM.texto('dash-ultima-venta',
      ultima ? `Última: ${Utils.Fmt.hora(ultima.fecha)}` : 'Sin ventas aún'
    );

    /* Balance de caja — solo si hay mandado */
    _actualizarBalanceCaja(m);
  }

  function _actualizarBalanceCaja(m) {
    let panel = document.getElementById('dash-balance-caja');
    if (m.totalMandado <= 0) {
      if (panel) panel.hidden = true;
      return;
    }
    if (!panel) {
      panel = document.createElement('div');
      panel.id        = 'dash-balance-caja';
      panel.className = 'dash-balance-caja';
      const kpis = document.querySelector('.dash-kpis');
      kpis?.parentElement?.insertBefore(panel, kpis.nextSibling);
    }
    panel.hidden = false;
    const pos = m.balanceCaja >= 0;
    panel.innerHTML = `
      <div class="dash-balance-caja__row">
        <span class="dash-balance-caja__label">
          ${pos ? '✅' : '📦'} Balance del día
          <small>(ventas − mandado)</small>
        </span>
        <span class="dash-balance-caja__valor ${pos ? 'dash-balance--pos' : 'dash-balance--neg'}">
          ${pos ? '+' : ''}${Utils.Fmt.precio(m.balanceCaja)}
        </span>
      </div>
      ${!pos ? `<p class="dash-balance-caja__nota">
        Invertiste más de lo que vendiste — normal en días de surtido.
        Ganancia por lo vendido: <strong>${Utils.Fmt.precio(m.totalUtilidad)}</strong>
      </p>` : ''}
    `;
  }


  /* ─────────────────────────────────────────────────────────
     GRÁFICA DE BARRAS POR HORA — CSS puro
     Muestra las horas del horario laboral (6am–10pm)
  ───────────────────────────────────────────────────────── */
  function _renderGraficaHoras(ventas) {
    const contenedor = document.getElementById('dash-grafica-horas');
    const ejeX       = document.getElementById('dash-eje-horas');
    if (!contenedor) return;

    /* Horas a mostrar: 6am a 10pm */
    const HORAS = [6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22];
    const horaActual = new Date().getHours();

    /* Agrupar ventas por hora */
    const ventasPorHora = {};
    HORAS.forEach(h => { ventasPorHora[h] = 0; });

    ventas.forEach(v => {
      const h = new Date(v.fecha).getHours();
      if (ventasPorHora[h] !== undefined) {
        ventasPorHora[h] += v.total;
      }
    });

    const maxValor = Math.max(...Object.values(ventasPorHora), 1);

    /* Barras */
    contenedor.innerHTML = HORAS.map(h => {
      const valor  = ventasPorHora[h] || 0;
      const altura = Math.round((valor / maxValor) * 100);
      const esPasada  = h < horaActual;
      const esActual  = h === horaActual;
      const tieneVentas = valor > 0;

      const clase = [
        'dash-barra',
        esActual   ? 'dash-barra--actual'   : '',
        esPasada && !tieneVentas ? 'dash-barra--vacia' : '',
        tieneVentas ? 'dash-barra--activa'  : '',
      ].filter(Boolean).join(' ');

      return `
        <div class="${clase}" style="--altura: ${altura}%"
          title="${_formatHora(h)}: ${Utils.Fmt.precio(valor)}"
          aria-label="${_formatHora(h)}: ${Utils.Fmt.precio(valor)}"
        >
          ${tieneVentas
            ? `<span class="dash-barra__valor">${Utils.Fmt.precio(valor)}</span>`
            : ''
          }
        </div>
      `;
    }).join('');

    /* Eje X con etiquetas de horas */
    if (ejeX) {
      ejeX.innerHTML = HORAS.map(h =>
        `<span class="dash-eje-label ${h === horaActual ? 'dash-eje-label--actual' : ''}">
          ${_formatHora(h)}
        </span>`
      ).join('');
    }
  }


  /* ─────────────────────────────────────────────────────────
     TOP PRODUCTOS DEL DÍA
  ───────────────────────────────────────────────────────── */
  function _renderTopProductos(top) {
    const lista = document.getElementById('dash-top-productos');
    if (!lista) return;

    if (top.length === 0) {
      lista.innerHTML = `
        <li class="dash-empty">Sin ventas todavía hoy</li>
      `;
      return;
    }

    const medallas = ['🥇', '🥈', '🥉', '4°', '5°'];

    lista.innerHTML = top.map((p, i) => `
      <li class="dash-top-item">
        <span class="dash-top-item__medal">${medallas[i] || `${i+1}°`}</span>
        <span class="dash-top-item__emoji">${p.emoji || '📦'}</span>
        <div class="dash-top-item__info">
          <span class="dash-top-item__nombre">${_esc(p.nombre)}</span>
          <span class="dash-top-item__uds">
            ${DB.Productos.formatearCantidad(p.cantidad, p.unidad || 'pza')}
          </span>
        </div>
        <span class="dash-top-item__total">${Utils.Fmt.precio(p.total)}</span>
      </li>
    `).join('');
  }


  /* ─────────────────────────────────────────────────────────
     ÚLTIMAS VENTAS EN TIEMPO REAL
  ───────────────────────────────────────────────────────── */
  function _renderUltimasVentas(ventas) {
    const lista = document.getElementById('dash-ultimas-ventas');
    if (!lista) return;

    const ultimas = ventas.slice(0, 8); /* Máx 8 */

    if (ultimas.length === 0) {
      lista.innerHTML = `
        <li class="dash-empty">Las ventas aparecerán aquí al instante</li>
      `;
      return;
    }

    lista.innerHTML = ultimas.map((v, idx) => `
      <li class="dash-venta-item ${idx === 0 ? 'dash-venta-item--nueva' : ''}">
        <div class="dash-venta-item__hora">${Utils.Fmt.hora(v.fecha)}</div>
        <div class="dash-venta-item__info">
          <span class="dash-venta-item__resumen">${_resumenItems(v.items)}</span>
          <span class="dash-venta-item__ganancia">
            +${Utils.Fmt.precio(v.utilidad)} ganancia
          </span>
        </div>
        <span class="dash-venta-item__total">${Utils.Fmt.precio(v.total)}</span>
      </li>
    `).join('');
  }


  /* ─────────────────────────────────────────────────────────
     GRÁFICA COMPARATIVA SEMANAL — CSS puro
  ───────────────────────────────────────────────────────── */
  function _renderGraficaSemana(porDia) {
    const contenedor = document.getElementById('dash-grafica-semana');
    if (!contenedor) return;

    const maxValor = Math.max(...porDia.map(d => d.total), 1);
    const hoy      = DB.utils.soloFecha();

    contenedor.innerHTML = porDia.map(dia => {
      const altura   = Math.round((dia.total / maxValor) * 100);
      const esHoy    = dia.fecha === hoy;
      const diaNom   = _nombreDia(dia.fecha);
      const tieneV   = dia.total > 0;

      return `
        <div class="dash-semana-col">
          <div
            class="dash-barra dash-barra--semana ${esHoy ? 'dash-barra--actual' : ''} ${tieneV ? 'dash-barra--activa' : 'dash-barra--vacia'}"
            style="--altura: ${altura}%"
            title="${diaNom}: ${Utils.Fmt.precio(dia.total)}"
          >
            ${tieneV
              ? `<span class="dash-barra__valor dash-barra__valor--sm">
                  ${Utils.Fmt.precio(dia.total)}
                </span>`
              : ''
            }
          </div>
          <span class="dash-eje-label ${esHoy ? 'dash-eje-label--actual' : ''}">
            ${diaNom}
          </span>
        </div>
      `;
    }).join('');
  }


  /* ─────────────────────────────────────────────────────────
     INSIGHT
  ───────────────────────────────────────────────────────── */
  function _renderInsight() {
    const texto = DB.Reportes.generarInsight();
    Utils.DOM.texto('dash-insight-texto', texto);
  }


  /* ─────────────────────────────────────────────────────────
     ALERTAS DE STOCK BAJO
  ───────────────────────────────────────────────────────── */
  function _renderAlertas() {
    const { agotados, bajos } = Utils.Stock.revisarAlertas();
    const total = agotados.length + bajos.length;

    /* Buscar o crear el panel de alertas */
    let panel = document.getElementById('dash-alertas');

    if (total === 0) {
      if (panel) panel.hidden = true;
      return;
    }

    if (!panel) {
      panel = document.createElement('div');
      panel.id        = 'dash-alertas';
      panel.className = 'dash-alertas';
      panel.setAttribute('role', 'alert');
      /* Insertar antes del insight */
      const insight = document.getElementById('dash-insight');
      insight?.parentElement?.insertBefore(panel, insight);
    }

    panel.hidden = false;
    panel.innerHTML = `
      <div class="dash-alertas__header">
        <span>⚠️ Alertas de inventario (${total})</span>
      </div>
      <ul class="dash-alertas__lista">
        ${agotados.map(p => `
          <li class="dash-alerta-item dash-alerta-item--agotado">
            <span>${p.emoji || '📦'} ${_esc(p.nombre)}</span>
            <span class="dash-alerta-item__badge">❌ Agotado</span>
          </li>
        `).join('')}
        ${bajos.map(p => `
          <li class="dash-alerta-item dash-alerta-item--bajo">
            <span>${p.emoji || '📦'} ${_esc(p.nombre)}</span>
            <span class="dash-alerta-item__badge">⚠️ Solo ${p.stock} uds</span>
          </li>
        `).join('')}
      </ul>
    `;
  }


  /* ─────────────────────────────────────────────────────────
     RELOJ — Actualiza la fecha/hora en el header
  ───────────────────────────────────────────────────────── */
  function _actualizarFecha() {
    const el = document.getElementById('dash-fecha');
    if (!el) return;
    const ahora = new Date();
    el.textContent = `${Utils.Fmt.fechaLarga()} · ${Utils.Fmt.hora()}`;
  }

  function _iniciarReloj() {
    if (_relojInterval) clearInterval(_relojInterval);
    /* Actualizar cada minuto */
    _relojInterval = setInterval(_actualizarFecha, 60000);
  }


  /* ─────────────────────────────────────────────────────────
     ANIMACIÓN DE VALORES — Swap suave
  ───────────────────────────────────────────────────────── */
  function _animarValor(elId, nuevoValor) {
    const el = document.getElementById(elId);
    if (!el) return;

    if (el.textContent === nuevoValor) return;

    /* Fade out → cambiar → fade in */
    el.style.transition = 'opacity 150ms ease, transform 150ms ease';
    el.style.opacity    = '0';
    el.style.transform  = 'translateY(-4px)';

    setTimeout(() => {
      el.textContent  = nuevoValor;
      el.style.opacity   = '1';
      el.style.transform = 'translateY(0)';
    }, 150);
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS
  ───────────────────────────────────────────────────────── */
  function _bindEventos() {

    /* ── Actualización instantánea al recibir venta nueva ── */
    Utils.Canal.escuchar('venta:nueva', ({ venta }) => {
      /* Solo actualizar si el dashboard está visible */
      if (!document.getElementById('app-dashboard') ||
           document.getElementById('app-dashboard').hidden) return;

      renderTodo();

      /* Flash visual en el KPI de ganancia para llamar la atención */
      _flashKPI('dash-ganancia');
    });

    /* Actualizar al registrar un gasto */
    Utils.Canal.escuchar('gasto:nuevo', () => {
      if (!document.getElementById('app-dashboard')?.hidden === false) return;
      renderTodo();
    });

    /* Actualizar alertas al cambiar un producto */
    Utils.Canal.escuchar('producto:cambio', () => {
      _renderAlertas();
    });

    /* Actualizar al cambiar config (nombre del negocio) */
    Utils.Canal.escuchar('config:cambio', ({ nombre }) => {
      if (nombre) Utils.DOM.texto('dash-nombre-negocio', nombre);
    });

    /* También escuchar el storage event para actualizaciones
       desde la misma pestaña (fallback de BroadcastChannel) */
    window.addEventListener('storage', (e) => {
      if (e.key && e.key.startsWith('vf_')) {
        if (!document.getElementById('app-dashboard')?.hidden) {
          renderTodo();
        }
      }
    });
  }

  /** Flash de color en un elemento KPI para señalar actualización */
  function _flashKPI(elId) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.classList.add('dash-kpi__valor--flash');
    setTimeout(() => el.classList.remove('dash-kpi__valor--flash'), 800);
  }


  /* ─────────────────────────────────────────────────────────
     HELPERS
  ───────────────────────────────────────────────────────── */

  function _formatHora(h) {
    return h < 12 ? `${h}am` : h === 12 ? '12pm' : `${h - 12}pm`;
  }

  function _nombreDia(fechaISO) {
    const d    = new Date(fechaISO + 'T12:00:00');
    const hoy  = DB.utils.soloFecha();
    const ayerD = new Date();
    ayerD.setDate(ayerD.getDate() - 1);
    const ayer = DB.utils.soloFecha(ayerD.toISOString());
    if (fechaISO === hoy)  return 'Hoy';
    if (fechaISO === ayer) return 'Ayer';
    return d.toLocaleDateString('es-MX', { weekday: 'short' });
  }

  function _resumenItems(items) {
    if (!items || items.length === 0) return '—';
    if (items.length === 1) return `${items[0].emoji || '•'} ${items[0].nombre}`;
    return `${items[0].emoji || '•'} ${items[0].nombre} +${items.length - 1}`;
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

window.DashboardModule = DashboardModule;
