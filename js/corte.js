/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — corte.js
   Módulo de corte de caja.

   Responsabilidades:
     - Abrir el modal de corte desde el FAB flotante
     - Calcular métricas del período seleccionado
     - Renderizar el ticket de corte en el modal
     - Imprimir vía TicketsModule
     - Enviar resumen por WhatsApp vía TicketsModule
     - Período: hoy / ayer / semana / semana pasada / mes / custom
═══════════════════════════════════════════════════════════ */

const CorteModule = (() => {
  'use strict';

  /* ─────────────────────────────────────────────────────────
     ESTADO
  ───────────────────────────────────────────────────────── */
  let _datosCortActual = null; /* Guardamos los datos del último corte generado */
  let _inicializado    = false;


  /* ─────────────────────────────────────────────────────────
     ABRIR MODAL
  ───────────────────────────────────────────────────────── */
  function abrir() {
    if (!_inicializado) {
      _bindEventos();
      _inicializado = true;
    }

    /* Cargar período por defecto desde config */
    const cfg           = DB.Config.obtener();
    const periodoDefecto = cfg.periodoCorte || 'dia';
    const selectTipo     = document.getElementById('corte-tipo');

    if (selectTipo) {
      selectTipo.value = _mapearPeriodoConfig(periodoDefecto);
    }

    /* Ocultar resultado previo */
    Utils.DOM.mostrar('corte-resultado', false);

    /* Fechas custom: poner hoy por defecto */
    const hoy = Utils.Fmt.hoyISO();
    const inputDesde = document.getElementById('corte-desde');
    const inputHasta = document.getElementById('corte-hasta');
    if (inputDesde) inputDesde.value = hoy;
    if (inputHasta) inputHasta.value = hoy;

    Utils.Modal.abrir('modal-corte');
  }


  /* ─────────────────────────────────────────────────────────
     GENERAR CORTE
  ───────────────────────────────────────────────────────── */
  function generar() {
    const tipo = document.getElementById('corte-tipo')?.value || 'hoy';

    /* Obtener rango de fechas según tipo */
    const rango = _obtenerRango(tipo);
    if (!rango) {
      Utils.Toast.alerta('Selecciona un período válido.');
      return;
    }

    /* Obtener datos del período */
    const ventas = DB.Ventas.delPeriodo(rango.desde, rango.hasta);
    const gastos = _gastosDelPeriodo(rango.desde, rango.hasta);

    /* Calcular métricas */
    const metricas     = DB.Reportes.calcular(ventas, gastos);
    const topProductos = DB.Reportes.topProductos(ventas, 5);

    /* Guardar para WhatsApp e impresión */
    _datosCortActual = {
      metricas,
      topProductos,
      gastos,
      periodoLabel: rango.label,
      ventas,
    };

    /* Renderizar en el modal */
    _renderCorte(metricas, topProductos, gastos, rango.label);

    /* Mostrar resultado */
    Utils.DOM.mostrar('corte-resultado', true);

    /* Scroll al resultado */
    setTimeout(() => {
      document.getElementById('corte-resultado')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }


  /* ─────────────────────────────────────────────────────────
     RENDER DEL TICKET DE CORTE EN EL MODAL
  ───────────────────────────────────────────────────────── */
  function _renderCorte(metricas, top, gastos, periodoLabel) {
    const cfg   = DB.Config.obtener();
    const fmt   = Utils.Fmt.precio;
    const pct   = Utils.Fmt.porcentaje;
    const ahora = Utils.Fmt.fechaHora(new Date().toISOString());

    /* Encabezado */
    Utils.DOM.texto('corte-nombre-negocio', cfg.nombre || 'Mi Negocio');
    Utils.DOM.texto('corte-periodo-label',  periodoLabel);
    Utils.DOM.texto('corte-fecha-gen',      `Generado: ${ahora}`);

    /* KPIs principales — SIEMPRE basados en ventas, nunca en mandado */
    Utils.DOM.texto('corte-total',       fmt(metricas.totalVentas));
    Utils.DOM.texto('corte-costos',      fmt(metricas.totalCostos));  /* costo de lo vendido */
    Utils.DOM.texto('corte-ganancia',    fmt(metricas.totalUtilidad)); /* ganancia real */
    Utils.DOM.texto('corte-margen',      pct(metricas.margen));
    Utils.DOM.texto('corte-num-ventas',  String(metricas.numVentas));
    Utils.DOM.texto('corte-ticket-prom', fmt(metricas.ticketPromedio));

    /* Nota de fuente de costos */
    const nota = document.getElementById('corte-costos-nota');
    if (nota) {
      nota.textContent = metricas.totalMandado > 0
        ? '(costo unitario de productos vendidos)'
        : '(estimado por costo de productos)';
    }

    /* Color de ganancia — siempre positiva porque es ganancia de ventas */
    const elGanancia = document.getElementById('corte-ganancia');
    if (elGanancia) {
      elGanancia.className = 'corte-kpi__valor corte-kpi__valor--ganancia';
    }

    /* Bloque de mandado/balance — solo si hay gastos registrados */
    const hayMandado = metricas.totalMandado > 0;
    const balanceWrap = document.getElementById('corte-balance-wrap');
    if (balanceWrap) {
      balanceWrap.hidden = !hayMandado;
      if (hayMandado) {
        Utils.DOM.texto('corte-mandado', fmt(metricas.totalMandado));
        Utils.DOM.texto('corte-balance', fmt(metricas.balanceCaja));
        const elBalance = document.getElementById('corte-balance');
        if (elBalance) {
          elBalance.className = 'corte-kpi__valor ' +
            (metricas.balanceCaja >= 0
              ? 'corte-kpi__valor--ganancia'
              : 'corte-kpi__valor--costo');
        }
        const notaBalance = document.getElementById('corte-balance-nota');
        if (notaBalance) {
          notaBalance.textContent = metricas.balanceCaja < 0
            ? `📦 Invertiste más de lo que vendiste — normal en días de surtido.`
            : `✅ Las ventas del período cubrieron el mandado.`;
        }
      }
    }

    /* Top productos */
    _renderTopCorte(top);

    /* Gastos */
    _renderGastosCorte(gastos, metricas);
  }

  function _renderTopCorte(top) {
    const lista = document.getElementById('corte-top-productos');
    if (!lista) return;

    if (top.length === 0) {
      lista.innerHTML = `<li class="corte-top-item">
        <span>Sin ventas en este período</span><span>—</span>
      </li>`;
      return;
    }

    const medallas = ['🥇', '🥈', '🥉', '4°', '5°'];
    lista.innerHTML = top.map((p, i) => `
      <li class="corte-top-item">
        <span>${medallas[i] || `${i+1}.`} ${p.emoji || ''} ${_esc(p.nombre)}
          <small style="color:var(--color-text-muted)">
            (${DB.Productos.formatearCantidad(p.cantidad, p.unidad || 'pza')})
          </small>
        </span>
        <span>${Utils.Fmt.precio(p.total)}</span>
      </li>
    `).join('');
  }

  function _renderGastosCorte(gastos, metricas) {
    const lista = document.getElementById('corte-gastos-lista');
    if (!lista) return;

    if (gastos.length === 0) {
      lista.innerHTML = `
        <li class="corte-gasto-item">
          <span>Sin gastos registrados en este período</span>
          <span>$0.00</span>
        </li>
        ${metricas?.costoVentas > 0 ? `
        <li class="corte-gasto-item" style="opacity:0.6;font-size:0.85em">
          <span>ℹ️ Costo estimado de productos vendidos</span>
          <span>${Utils.Fmt.precio(metricas.costoVentas)}</span>
        </li>` : ''}
      `;
      return;
    }

    const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);

    lista.innerHTML = gastos.map(g => `
      <li class="corte-gasto-item">
        <span>
          ${_esc(g.descripcion)}
          ${g.productoNom
            ? `<small style="color:var(--color-text-muted)"> → ${_esc(g.productoNom)}</small>`
            : ''}
        </span>
        <span>${Utils.Fmt.precio(g.monto)}</span>
      </li>
    `).join('') + `
      <li class="corte-gasto-item corte-gasto-item--total">
        <strong>Total mandado</strong>
        <strong>${Utils.Fmt.precio(totalGastos)}</strong>
      </li>
    `;
  }


  /* ─────────────────────────────────────────────────────────
     IMPRIMIR
  ───────────────────────────────────────────────────────── */
  function imprimir() {
    if (!_datosCortActual) {
      Utils.Toast.alerta('Genera el corte primero.');
      return;
    }
    TicketsModule.imprimirCorte();
  }


  /* ─────────────────────────────────────────────────────────
     ENVIAR POR WHATSAPP
  ───────────────────────────────────────────────────────── */
  function enviarWhatsApp() {
    if (!_datosCortActual) {
      Utils.Toast.alerta('Genera el corte primero.');
      return;
    }
    TicketsModule.enviarCorteWhatsApp(_datosCortActual);
  }


  /* ─────────────────────────────────────────────────────────
     OBTENER RANGO DE FECHAS SEGÚN TIPO
     ⚠️ IMPORTANTE: Las ventas se guardan en ISO (UTC).
     Los rangos deben construirse en hora LOCAL para que
     "hoy" signifique el día real del usuario, no UTC.
  ───────────────────────────────────────────────────────── */
  function _obtenerRango(tipo) {
    const ahora = new Date();

    switch (tipo) {

      case 'hoy': {
        /* Inicio y fin del día en hora LOCAL */
        const desde = _inicioDelDia(ahora);
        const hasta = _finDelDia(ahora);
        return {
          desde: desde.toISOString(),
          hasta: hasta.toISOString(),
          label: `Hoy ${Utils.Fmt.fechaCorta(ahora.toISOString())}`,
        };
      }

      case 'ayer': {
        const ayer  = new Date(ahora);
        ayer.setDate(ahora.getDate() - 1);
        return {
          desde: _inicioDelDia(ayer).toISOString(),
          hasta: _finDelDia(ayer).toISOString(),
          label: `Ayer ${Utils.Fmt.fechaCorta(ayer.toISOString())}`,
        };
      }

      case 'semana': {
        /* Lunes de esta semana en hora local */
        const lunes = new Date(ahora);
        lunes.setDate(ahora.getDate() - ((ahora.getDay() + 6) % 7));
        const domingo = new Date(lunes);
        domingo.setDate(lunes.getDate() + 6);
        return {
          desde: _inicioDelDia(lunes).toISOString(),
          hasta: _finDelDia(domingo).toISOString(),
          label: `Semana ${Utils.Fmt.fechaCorta(lunes.toISOString())} – ${Utils.Fmt.fechaCorta(domingo.toISOString())}`,
        };
      }

      case 'semana-pasada': {
        const lunes = new Date(ahora);
        lunes.setDate(ahora.getDate() - ((ahora.getDay() + 6) % 7) - 7);
        const domingo = new Date(lunes);
        domingo.setDate(lunes.getDate() + 6);
        return {
          desde: _inicioDelDia(lunes).toISOString(),
          hasta: _finDelDia(domingo).toISOString(),
          label: `Semana pasada: ${Utils.Fmt.fechaCorta(lunes.toISOString())} – ${Utils.Fmt.fechaCorta(domingo.toISOString())}`,
        };
      }

      case 'mes': {
        const primerDia = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
        const ultimoDia = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0);
        return {
          desde: _inicioDelDia(primerDia).toISOString(),
          hasta: _finDelDia(ultimoDia).toISOString(),
          label: primerDia.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }),
        };
      }

      case 'personalizado': {
        const desdeVal = document.getElementById('corte-desde')?.value;
        const hastaVal = document.getElementById('corte-hasta')?.value;
        if (!desdeVal || !hastaVal) {
          Utils.Val.marcarError('corte-desde', 'Selecciona las fechas');
          return null;
        }
        /* Parsear como fecha LOCAL, no UTC */
        const [dy, dm, dd] = desdeVal.split('-').map(Number);
        const [hy, hm, hd] = hastaVal.split('-').map(Number);
        const desdeFecha = new Date(dy, dm - 1, dd);
        const hastaFecha = new Date(hy, hm - 1, hd);
        if (desdeFecha > hastaFecha) {
          Utils.Val.marcarError('corte-desde', 'La fecha inicial debe ser anterior a la final');
          return null;
        }
        return {
          desde: _inicioDelDia(desdeFecha).toISOString(),
          hasta: _finDelDia(hastaFecha).toISOString(),
          label: `${Utils.Fmt.fechaCorta(desdeFecha.toISOString())} – ${Utils.Fmt.fechaCorta(hastaFecha.toISOString())}`,
        };
      }

      default:
        return null;
    }
  }

  /** Retorna el inicio del día (00:00:00.000) en hora local como objeto Date */
  function _inicioDelDia(fecha) {
    return new Date(
      fecha.getFullYear(),
      fecha.getMonth(),
      fecha.getDate(),
      0, 0, 0, 0
    );
  }

  /** Retorna el fin del día (23:59:59.999) en hora local como objeto Date */
  function _finDelDia(fecha) {
    return new Date(
      fecha.getFullYear(),
      fecha.getMonth(),
      fecha.getDate(),
      23, 59, 59, 999
    );
  }

  /**
   * Filtra gastos dentro de un período.
   * Usa fechaDia (YYYY-MM-DD local) para comparar, que es más confiable
   * que comparar fechas ISO con posibles diferencias de zona horaria.
   */
  function _gastosDelPeriodo(desdeISO, hastaISO) {
    const desde = new Date(desdeISO);
    const hasta = new Date(hastaISO);

    return DB.Gastos.todos().filter(g => {
      /* Intentar primero con fechaDia (más confiable) */
      if (g.fechaDia) {
        const [y, m, d] = g.fechaDia.split('-').map(Number);
        const fechaLocal = new Date(y, m - 1, d, 12, 0, 0); /* Mediodía para evitar ambigüedad */
        return fechaLocal >= desde && fechaLocal <= hasta;
      }
      /* Fallback: usar fecha ISO */
      const f = new Date(g.fecha);
      return f >= desde && f <= hasta;
    });
  }

  /** Mapea el valor de config ('dia'|'semana'|'turno') al valor del select */
  function _mapearPeriodoConfig(valor) {
    const mapa = { dia: 'hoy', semana: 'semana', turno: 'personalizado' };
    return mapa[valor] || 'hoy';
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS
  ───────────────────────────────────────────────────────── */
  function _bindEventos() {

    /* Mostrar/ocultar rango personalizado */
    document.getElementById('corte-tipo')
      ?.addEventListener('change', (e) => {
        const rangoCustom = document.getElementById('corte-rango-custom');
        if (rangoCustom) {
          rangoCustom.hidden = e.target.value !== 'personalizado';
        }
        /* Ocultar resultado anterior al cambiar período */
        Utils.DOM.mostrar('corte-resultado', false);
        _datosCortActual = null;
      });

    /* Generar corte */
    document.getElementById('btn-generar-corte')
      ?.addEventListener('click', generar);

    /* Imprimir */
    document.getElementById('btn-imprimir-corte')
      ?.addEventListener('click', imprimir);

    /* WhatsApp */
    document.getElementById('btn-whatsapp-corte')
      ?.addEventListener('click', enviarWhatsApp);
  }


  /* ─────────────────────────────────────────────────────────
     HELPERS
  ───────────────────────────────────────────────────────── */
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
    abrir,
    generar,
    imprimir,
    enviarWhatsApp,
  };

})();

window.CorteModule = CorteModule;
