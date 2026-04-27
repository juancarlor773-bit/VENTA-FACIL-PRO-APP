/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — tickets.js
   Generación de tickets para venta y corte de caja.

   Salidas disponibles:
     1. Impresora térmica (58mm / 80mm) vía window.print()
     2. WhatsApp         vía wa.me con texto pre-armado
     3. Compartir nativo vía navigator.share() (móvil)
     4. Copiar al portapapeles

   El ticket de impresión vive en un <div id="ticket-print">
   que print.css hace visible SOLO al imprimir, ocultando
   todo lo demás de la app.
═══════════════════════════════════════════════════════════ */

const TicketsModule = (() => {
  'use strict';

  const TICKET_PRINT_ID = 'ticket-print';


  /* ─────────────────────────────────────────────────────────
     TICKET DE VENTA — Imprimir térmica
  ───────────────────────────────────────────────────────── */

  /**
   * Imprime el ticket de una venta en impresora térmica.
   * @param {Object} venta — objeto venta de DB.Ventas
   */
  function imprimirVenta(venta) {
    if (!venta) return;
    const html = _generarHTMLVenta(venta);
    _inyectarYImprimir(html);
  }

  function _generarHTMLVenta(venta) {
    const cfg    = DB.Config.obtener();
    const nombre = cfg.nombre || 'Mi Negocio';
    const fecha  = Utils.Fmt.fechaCorta(venta.fecha);
    const hora   = Utils.Fmt.hora(venta.fecha);
    const fmt    = Utils.Fmt.precio;
    const linea  = '- - - - - - - - - - - - - - -';

    const items = venta.items.map(i => {
      const cantLabel = DB.Productos.formatearCantidad(i.cantidad, i.unidad || 'pza');
      return `
      <div class="tk-item">
        <span class="tk-item__nombre">${_esc(_truncar(i.nombre, 22))}</span>
        <div class="tk-item__fila">
          <span class="tk-item__cant">${cantLabel} × ${fmt(i.precio)}/${i.unidad||'pza'}</span>
          <span class="tk-item__sub">${fmt(i.subtotal)}</span>
        </div>
      </div>
    `;
    }).join('');

    return `
      <div class="tk-wrap">
        <div class="tk-header">
          <p class="tk-negocio">${_esc(nombre)}</p>
          <p class="tk-fecha">${fecha} · ${hora}</p>
          <p class="tk-folio">Folio: ${venta.id.split('_')[0]}</p>
        </div>
        <p class="tk-linea">${linea}</p>
        <div class="tk-items">${items}</div>
        <p class="tk-linea">${linea}</p>
        <div class="tk-totales">
          <div class="tk-total-fila">
            <span>TOTAL</span>
            <span class="tk-total-valor">${fmt(venta.total)}</span>
          </div>
        </div>
        <p class="tk-linea">${linea}</p>
        <div class="tk-footer">
          <p>¡Gracias por su compra!</p>
          <p>Vuelva pronto 🙏</p>
          <p class="tk-powered">VentaFácil PRO</p>
        </div>
      </div>
    `;
  }


  /* ─────────────────────────────────────────────────────────
     TICKET DE VENTA — WhatsApp / Compartir nativo
  ───────────────────────────────────────────────────────── */

  /**
   * Envía el ticket de venta por WhatsApp.
   * Intenta navigator.share() primero (móvil/tablet).
   * Si no disponible, abre wa.me (desktop).
   */
  async function enviarWhatsApp(venta) {
    if (!venta) return;
    const texto = _generarTextoVenta(venta);

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Ticket — ${DB.Config.obtener().nombre || 'VentaFácil PRO'}`,
          text:  texto,
        });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
        /* Otro error → fallback */
      }
    }

    const url = `https://wa.me/?text=${encodeURIComponent(texto)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function _generarTextoVenta(venta) {
    const cfg    = DB.Config.obtener();
    const nombre = cfg.nombre || 'Mi Negocio';
    const fecha  = Utils.Fmt.fechaCorta(venta.fecha);
    const hora   = Utils.Fmt.hora(venta.fecha);
    const fmt    = Utils.Fmt.precio;
    const sep    = '――――――――――――――――――――';

    const items = venta.items.map(i => {
      const cantLabel = DB.Productos.formatearCantidad(i.cantidad, i.unidad || 'pza');
      return `  ${i.emoji || '•'} ${i.nombre}\n` +
             `     ${cantLabel} × ${fmt(i.precio)}/${i.unidad||'pza'} = ${fmt(i.subtotal)}`;
    }).join('\n');

    return [
      `🛒 *${nombre}*`,
      `📅 ${fecha}  🕐 ${hora}`,
      sep,
      items,
      sep,
      `💰 *TOTAL: ${fmt(venta.total)}*`,
      sep,
      `¡Gracias por su compra! 🙏`,
      `_Generado con VentaFácil PRO_`,
    ].join('\n');
  }

  /**
   * Copia el ticket de venta al portapapeles.
   */
  async function copiarTicket(venta) {
    if (!venta) return;
    const texto = _generarTextoVenta(venta);
    try {
      await navigator.clipboard.writeText(texto);
      Utils.Toast.ok('Ticket copiado al portapapeles 📋');
    } catch {
      Utils.Toast.error('No se pudo copiar el ticket.');
    }
  }


  /* ─────────────────────────────────────────────────────────
     TICKET DE CORTE — Texto plano para WhatsApp
  ───────────────────────────────────────────────────────── */

  /**
   * Genera el texto del corte de caja para WhatsApp.
   * @param {Object} datos
   *   metricas     — resultado de DB.Reportes.calcular()
   *   topProductos — array de top productos
   *   gastos       — array de gastos del período
   *   periodoLabel — string descriptivo del período
   */
  function generarTextoCorte(datos) {
    const cfg    = DB.Config.obtener();
    const nombre = cfg.nombre || 'Mi Negocio';
    const fmt    = Utils.Fmt.precio;
    const pct    = Utils.Fmt.porcentaje;
    const sep1   = '══════════════════════';
    const sep2   = '──────────────────────';
    const ahora  = Utils.Fmt.fechaHora(new Date().toISOString());

    const {
      metricas,
      topProductos = [],
      gastos       = [],
      periodoLabel = 'Período',
    } = datos;

    const topTexto = topProductos.length > 0
      ? topProductos.map((p, i) => {
          const cantLabel = DB.Productos.formatearCantidad(p.cantidad, p.unidad || 'pza');
          return `  ${i + 1}. ${p.emoji || '•'} ${p.nombre}\n` +
                 `     ${cantLabel} · ${fmt(p.total)}`;
        }).join('\n')
      : '  Sin ventas en este período';

    /* Gastos del mandado */
    const hayGastos    = gastos.length > 0;
    const totalMandado = gastos.reduce((s, g) => s + g.monto, 0);
    const gastosTexto  = hayGastos
      ? gastos.slice(0, 8).map(g =>
          `  • ${g.descripcion}: ${fmt(g.monto)}`
        ).join('\n') + `\n  Total: ${fmt(totalMandado)}`
      : '  Sin gastos registrados';

    /* Nota de fuente de costos */
    const notaCostos = metricas.totalMandado > 0
      ? '  (basado en mandado registrado)'
      : '  (estimado por costo de productos)';

    return [
      `🧾 *CORTE DE CAJA*`,
      `🏪 *${nombre}*`,
      `📅 ${periodoLabel}`,
      `🕐 Generado: ${ahora}`,
      sep1,
      `📊 *RESUMEN*`,
      `  💵 Vendido:    ${fmt(metricas.totalVentas)}`,
      `  🛍️ Costos:     ${fmt(metricas.totalCostos)}`,
      notaCostos,
      `  💰 *Ganancia:   ${fmt(metricas.totalUtilidad)}*`,
      `  📈 Margen:     ${pct(metricas.margen)}`,
      sep2,
      `  🔢 Ventas:     ${metricas.numVentas}`,
      `  🎫 Ticket avg: ${fmt(metricas.ticketPromedio)}`,
      sep1,
      `🏆 *TOP PRODUCTOS*`,
      topTexto,
      sep1,
      `🛒 *GASTOS / MANDADO*`,
      gastosTexto,
      sep1,
      `_VentaFácil PRO_`,
    ].join('\n');
  }

  /**
   * Envía el corte de caja por WhatsApp.
   * Si hay teléfono del dueño en config, envía directo a ese número.
   */
  async function enviarCorteWhatsApp(datos) {
    const texto    = generarTextoCorte(datos);
    const cfg      = DB.Config.obtener();
    const telefono = (cfg.telefono || '').replace(/\D/g, '');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Corte de caja — ${cfg.nombre || 'VentaFácil PRO'}`,
          text:  texto,
        });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }

    /* Si hay teléfono del dueño → enviar directo, si no → selector */
    const url = telefono
      ? `https://wa.me/${telefono}?text=${encodeURIComponent(texto)}`
      : `https://wa.me/?text=${encodeURIComponent(texto)}`;

    window.open(url, '_blank', 'noopener,noreferrer');
  }


  /* ─────────────────────────────────────────────────────────
     IMPRESIÓN — Motor
     Inyecta HTML en #ticket-print.
     print.css oculta todo y muestra solo ese div.
  ───────────────────────────────────────────────────────── */

  function _inyectarYImprimir(html) {
    let contenedor = document.getElementById(TICKET_PRINT_ID);
    if (!contenedor) {
      contenedor = document.createElement('div');
      contenedor.id = TICKET_PRINT_ID;
      document.body.appendChild(contenedor);
    }
    contenedor.innerHTML = html;
    requestAnimationFrame(() => window.print());
  }

  /**
   * Imprime el ticket de corte de caja.
   * Clona el bloque #corte-ticket que ya renderizó corte.js.
   */
  function imprimirCorte() {
    const corteTicket = document.getElementById('corte-ticket');
    if (!corteTicket) {
      Utils.Toast.error('Primero genera el corte para poder imprimir.');
      return;
    }

    let contenedor = document.getElementById(TICKET_PRINT_ID);
    if (!contenedor) {
      contenedor = document.createElement('div');
      contenedor.id = TICKET_PRINT_ID;
      document.body.appendChild(contenedor);
    }

    contenedor.innerHTML = corteTicket.outerHTML;
    requestAnimationFrame(() => window.print());
  }


  /* ─────────────────────────────────────────────────────────
     HELPERS
  ───────────────────────────────────────────────────────── */

  function _truncar(str, max) {
    const s = String(str || '');
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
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
    imprimirVenta,
    enviarWhatsApp,
    copiarTicket,
    generarTextoCorte,
    enviarCorteWhatsApp,
    imprimirCorte,
  };

})();

window.TicketsModule = TicketsModule;
