/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — ventas.js
   Corazón de la app. Maneja el carrito y el cobro.

   Responsabilidades:
     - Renderizar grid de botones de productos
     - Gestionar el carrito (agregar, quitar, limpiar)
     - Pantalla de cobro (resumen + confirmar)
     - Descontar stock al confirmar venta
     - Emitir 'venta:nueva' al canal (actualiza dashboard)
     - Disparar tickets si el usuario lo eligió
═══════════════════════════════════════════════════════════ */

const VentasModule = (() => {
  'use strict';

  /* ─────────────────────────────────────────────────────────
     ESTADO DEL CARRITO
     { productoId: cantidad }
  ───────────────────────────────────────────────────────── */
  let _carrito      = {};
  let _filtroBusq   = '';
  let _inicializado = false;


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN
  ───────────────────────────────────────────────────────── */
  function init() {
    if (!_inicializado) {
      _bindEventos();
      _inicializado = true;
    }
    renderGrid();
    _actualizarBarraCarrito();
  }


  /* ─────────────────────────────────────────────────────────
     GRID DE PRODUCTOS — Botones de venta
  ───────────────────────────────────────────────────────── */
  function renderGrid() {
    const grid    = document.getElementById('productos-grid');
    const empty   = document.getElementById('ventas-empty');
    if (!grid) return;

    let productos = DB.Productos.activos();

    /* Aplicar filtro de búsqueda */
    if (_filtroBusq.trim()) {
      const q = _filtroBusq.toLowerCase().trim();
      productos = productos.filter(p =>
        p.nombre.toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q) ||
        (p.emoji || '').includes(q)
      );
    }

    /* Mostrar estado vacío correcto */
    if (productos.length === 0) {
      if (_filtroBusq.trim()) {
        /* Sin resultados de búsqueda */
        grid.innerHTML = `
          <div class="ventas-sin-resultados">
            <span class="ventas-sin-resultados__icon">🔍</span>
            <p class="ventas-sin-resultados__msg">
              Sin resultados para<br><strong>"${_esc(_filtroBusq)}"</strong>
            </p>
          </div>
        `;
        if (empty) empty.hidden = true;
      } else {
        grid.innerHTML = '';
        if (empty) empty.hidden = false;
      }
      return;
    }

    if (empty) empty.hidden = true;
    grid.innerHTML = productos.map(p => _renderBotonProducto(p)).join('');

    grid.onclick = (e) => {
      const btn = e.target.closest('.producto-btn');
      if (!btn) return;
      const id = btn.dataset.id;
      if (id) _agregarAlCarrito(id, btn);
    };
  }

  /** Genera el HTML de un botón de producto */
  function _renderBotonProducto(p) {
    const cantidad    = _carrito[p.id]?.cantidad || 0;
    const badge       = cantidad > 0
      ? `<span class="producto-btn__badge">${DB.Productos.formatearCantidad(cantidad, p.unidad)}</span>`
      : '';

    const agotado      = p.stock !== null && p.stock !== undefined && p.stock <= 0;
    const claseAgotado = agotado ? 'producto-btn--agotado' : '';
    const esFraccion   = p.fraccion || ['kg','g','lt','ml'].includes(p.unidad || 'pza');

    return `
      <button
        class="producto-btn ${claseAgotado} ${esFraccion ? 'producto-btn--fraccion' : ''}"
        data-id="${p.id}"
        data-fraccion="${esFraccion}"
        role="listitem"
        aria-label="${_esc(p.nombre)}, ${Utils.Fmt.precio(p.precio)} por ${p.unidad || 'pza'}"
        ${agotado ? 'disabled aria-disabled="true"' : ''}
      >
        ${badge}
        <span class="producto-btn__emoji" aria-hidden="true">${p.emoji || '📦'}</span>
        <span class="producto-btn__nombre">${_esc(p.nombre)}</span>
        <span class="producto-btn__precio">
          ${Utils.Fmt.precio(p.precio)}
          <span class="producto-btn__unidad">/${p.unidad || 'pza'}</span>
        </span>
        ${agotado ? '<span class="producto-btn__agotado">Agotado</span>' : ''}
      </button>
    `;
  }


  /* ─────────────────────────────────────────────────────────
     CARRITO — Lógica
  ───────────────────────────────────────────────────────── */

  /** Agrega al carrito. Para productos de fracción abre input de cantidad */
  function _agregarAlCarrito(productoId, btnEl) {
    const prod = DB.Productos.porId(productoId);
    if (!prod) return;

    /* Verificar stock */
    if (prod.stock !== null && prod.stock !== undefined) {
      const enCarrito = _carrito[productoId]?.cantidad || 0;
      if (enCarrito >= prod.stock) {
        Utils.Toast.alerta(`Solo hay ${prod.stock} ${prod.unidad || 'pzas'} de "${prod.nombre}"`);
        return;
      }
    }

    /* Producto con fracción (kg, g, lt, ml) → pedir cantidad */
    if (prod.fraccion) {
      _pedirCantidadFraccion(prod, btnEl);
      return;
    }

    /* Producto entero → sumar 1 */
    if (!_carrito[productoId]) {
      _carrito[productoId] = { cantidad: 0, unidad: prod.unidad || 'pza' };
    }
    _carrito[productoId].cantidad += 1;

    if (btnEl) Utils.DOM.pop(btnEl);
    _actualizarBadgeBoton(productoId);
    _actualizarBarraCarrito();
  }

  /**
   * Muestra un prompt para ingresar la cantidad en kg/lt.
   * En Fase 2 esto será un modal propio con numpad.
   */
  function _pedirCantidadFraccion(prod, btnEl) {
    const actual = _carrito[prod.id]?.cantidad || 0;
    const msg    = `¿Cuántos ${prod.unidad} de "${prod.nombre}"?\n` +
                   `(Precio: ${Utils.Fmt.precio(prod.precio)}/${prod.unidad})\n` +
                   `Ingresa el peso/cantidad (Ej: 1.5)`;

    const input = prompt(msg, actual > 0 ? actual : '');
    if (input === null) return; /* Canceló */

    const cantidad = parseFloat(input);
    if (isNaN(cantidad) || cantidad <= 0) {
      Utils.Toast.alerta('Ingresa una cantidad válida mayor a 0');
      return;
    }

    _carrito[prod.id] = { cantidad, unidad: prod.unidad };

    if (btnEl) Utils.DOM.pop(btnEl);
    _actualizarBadgeBoton(prod.id);
    _actualizarBarraCarrito();
    Utils.Toast.ok(`${DB.Productos.formatearCantidad(cantidad, prod.unidad)} de ${prod.nombre} agregado`);
  }

  /** Quita 1 unidad (o elimina si es fracción) */
  function _quitarDelCarrito(productoId) {
    if (!_carrito[productoId]) return;
    const prod = DB.Productos.porId(productoId);
    const esFraccion = prod?.fraccion;

    if (esFraccion) {
      /* Para fracciones, quitar directo */
      delete _carrito[productoId];
    } else {
      _carrito[productoId].cantidad--;
      if (_carrito[productoId].cantidad <= 0) {
        delete _carrito[productoId];
      }
    }
    _actualizarBadgeBoton(productoId);
    _actualizarBarraCarrito();
  }

  /** Elimina completamente del carrito */
  function _eliminarDelCarrito(productoId) {
    delete _carrito[productoId];
    _actualizarBadgeBoton(productoId);
    _actualizarBarraCarrito();
  }

  /** Vacía el carrito */
  function _limpiarCarrito() {
    _carrito = {};
    renderGrid();
    _actualizarBarraCarrito();
  }

  function _carritoVacio() {
    return Object.keys(_carrito).length === 0;
  }

  function _calcularTotal() {
    return Object.entries(_carrito).reduce((suma, [id, item]) => {
      const prod = DB.Productos.porId(id);
      return suma + (prod ? prod.precio * item.cantidad : 0);
    }, 0);
  }

  function _totalUnidades() {
    return Object.values(_carrito).reduce((s, item) => s + item.cantidad, 0);
  }


  /* ─────────────────────────────────────────────────────────
     UI — Actualizaciones parciales (sin re-render total)
  ───────────────────────────────────────────────────────── */

  /** Actualiza solo el badge en el botón del grid */
  function _actualizarBadgeBoton(productoId) {
    const btn = document.querySelector(
      `#productos-grid .producto-btn[data-id="${productoId}"]`
    );
    if (!btn) return;

    const item    = _carrito[productoId];
    const prod    = DB.Productos.porId(productoId);
    const cantidad = item?.cantidad || 0;
    let badge = btn.querySelector('.producto-btn__badge');

    if (cantidad > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'producto-btn__badge';
        btn.prepend(badge);
      }
      badge.textContent = DB.Productos.formatearCantidad(cantidad, prod?.unidad || 'pza');
      Utils.DOM.pop(badge);
    } else {
      badge?.remove();
    }
  }

  /** Actualiza la barra superior del carrito */
  function _actualizarBarraCarrito() {
    const total = _calcularTotal();
    const items = Object.keys(_carrito).length;
    const vacio = _carritoVacio();

    Utils.DOM.texto('carrito-total', Utils.Fmt.precio(total));
    Utils.DOM.texto('carrito-count',
      items === 0
        ? '0 productos'
        : `${items} ${items === 1 ? 'producto' : 'productos'}`
    );

    const btnCobrar = document.getElementById('btn-cobrar');
    if (btnCobrar) btnCobrar.disabled = vacio;
  }


  /* ─────────────────────────────────────────────────────────
     VISTA DE COBRO — Render del resumen
  ───────────────────────────────────────────────────────── */
  function renderCobro() {
    const lista = document.getElementById('cobro-lista');
    if (!lista) return;

    /* Construir items enriquecidos con unidad */
    const items = Object.entries(_carrito).map(([id, item]) => {
      const prod     = DB.Productos.porId(id);
      if (!prod) return null;
      const cantidad = item.cantidad;
      const unidad   = prod.unidad || 'pza';
      const subtotal = prod.precio * cantidad;
      return { prod, cantidad, unidad, subtotal };
    }).filter(Boolean);

    if (items.length === 0) { Router.ir('ventas'); return; }

    lista.innerHTML = items.map(({ prod, cantidad, unidad, subtotal }) => {
      const esFraccion = prod.fraccion;
      const cantLabel  = DB.Productos.formatearCantidad(cantidad, unidad);

      return `
        <li class="cobro-item" data-id="${prod.id}">
          <span class="cobro-item__emoji">${prod.emoji || '📦'}</span>

          <div class="cobro-item__info">
            <span class="cobro-item__nombre">${_esc(prod.nombre)}</span>
            <span class="cobro-item__precio-unit">
              ${Utils.Fmt.precio(prod.precio)}/${unidad}
            </span>
          </div>

          <div class="cobro-item__qty">
            ${esFraccion
              ? `<button class="cobro-item__qty-btn cobro-item__qty-btn--edit"
                   data-accion="editar-kg" data-id="${prod.id}"
                   aria-label="Editar cantidad de ${_esc(prod.nombre)}">✏️</button>
                 <span class="cobro-item__qty-num cobro-item__qty-num--kg">${cantLabel}</span>`
              : `<button class="cobro-item__qty-btn"
                   data-accion="restar" data-id="${prod.id}"
                   aria-label="Quitar uno">−</button>
                 <span class="cobro-item__qty-num">${cantidad}</span>
                 <button class="cobro-item__qty-btn"
                   data-accion="sumar" data-id="${prod.id}"
                   aria-label="Agregar uno">+</button>`
            }
          </div>

          <span class="cobro-item__subtotal">${Utils.Fmt.precio(subtotal)}</span>

          <button class="cobro-item__eliminar"
            data-accion="eliminar" data-id="${prod.id}"
            aria-label="Eliminar ${_esc(prod.nombre)}">✕</button>
        </li>
      `;
    }).join('');

    const total = items.reduce((s, i) => s + i.subtotal, 0);
    Utils.DOM.texto('cobro-subtotal',    Utils.Fmt.precio(total));
    Utils.DOM.texto('cobro-total-final', Utils.Fmt.precio(total));

    lista.onclick = (e) => {
      const btn    = e.target.closest('[data-accion]');
      if (!btn) return;
      const accion = btn.dataset.accion;
      const id     = btn.dataset.id;

      if (accion === 'sumar')    _agregarAlCarrito(id);
      if (accion === 'restar')   _quitarDelCarrito(id);
      if (accion === 'eliminar') _eliminarDelCarrito(id);
      if (accion === 'editar-kg') {
        const prod = DB.Productos.porId(id);
        if (prod) _pedirCantidadFraccion(prod, null);
      }

      if (_carritoVacio()) { Router.ir('ventas'); return; }
      renderCobro();
    };
  }


  /* ─────────────────────────────────────────────────────────
     CONFIRMAR VENTA
  ───────────────────────────────────────────────────────── */
  async function _confirmarVenta() {
    if (_carritoVacio()) return;

    /* Construir lista de items para DB (nuevo formato { cantidad, unidad }) */
    const items = Object.entries(_carrito).map(([productoId, item]) => ({
      productoId,
      cantidad: item.cantidad,
    }));

    /* Registrar la venta en la base de datos */
    const venta = DB.Ventas.crear(items);
    if (!venta) {
      Utils.Toast.error('No se pudo registrar la venta.');
      return;
    }

    /* Descontar stock de cada producto vendido */
    const alertasStock = [];
    venta.items.forEach(item => {
      const prod = DB.Productos.porId(item.productoId);
      if (prod && prod.stock !== null && prod.stock !== undefined) {
        const nuevoStock = Math.max(0, prod.stock - item.cantidad);
        DB.Productos.actualizar(item.productoId, { stock: nuevoStock });

        /* Verificar nivel DESPUÉS de actualizar, leyendo el valor nuevo */
        const prodActualizado = DB.Productos.porId(item.productoId);
        if (prodActualizado) {
          const nivel = Utils.Stock.nivel(prodActualizado);
          if (nivel === 'agotado') {
            alertasStock.push(`❌ "${prodActualizado.nombre}" se agotó`);
            Utils.Canal.emitir('stock:bajo', { producto: prodActualizado });
          } else if (nivel === 'bajo') {
            alertasStock.push(`⚠️ "${prodActualizado.nombre}" stock bajo: ${prodActualizado.stock} ${prodActualizado.unidad || 'uds'}`);
            Utils.Canal.emitir('stock:bajo', { producto: prodActualizado });
          }
        }
      }
    });

    /* Emitir evento al canal para actualizar dashboard en tiempo real */
    Utils.Canal.emitir('venta:nueva', { venta });

    /* Toast de confirmación con ganancia */
    const ganancia = Utils.Fmt.precio(venta.utilidad);
    Utils.Toast.ok(`✅ Venta de ${Utils.Fmt.precio(venta.total)} · Ganancia: ${ganancia}`);

    /* Mostrar alertas de stock DESPUÉS del toast de confirmación */
    alertasStock.forEach((msg, i) => {
      setTimeout(() => Utils.Toast.alerta(msg, 6000), (i + 1) * 600);
    });

    /* Opciones de ticket */
    const imprimirTicket = document.getElementById('ticket-imprimir')?.checked;
    const ticketWA       = document.getElementById('ticket-whatsapp')?.checked;

    if (imprimirTicket && typeof TicketsModule !== 'undefined') {
      TicketsModule.imprimirVenta(venta);
    }
    if (ticketWA && typeof TicketsModule !== 'undefined') {
      TicketsModule.enviarWhatsApp(venta);
    }

    /* Limpiar carrito y regresar a ventas */
    _limpiarCarrito();
    Router.ir('ventas');
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS
  ───────────────────────────────────────────────────────── */
  function _bindEventos() {

    /* Botón "Cobrar" en la barra del carrito */
    document.getElementById('btn-cobrar')
      ?.addEventListener('click', () => {
        if (!_carritoVacio()) Router.ir('cobro');
      });

    /* Buscador de ventas */
    const inputBuscar  = document.getElementById('ventas-buscar');
    const btnLimpiar   = document.getElementById('ventas-buscar-limpiar');

    inputBuscar?.addEventListener('input', (e) => {
      _filtroBusq = e.target.value;
      /* Mostrar/ocultar botón de limpiar */
      if (btnLimpiar) btnLimpiar.hidden = !_filtroBusq;
      renderGrid();
    });

    /* Limpiar búsqueda */
    btnLimpiar?.addEventListener('click', () => {
      _filtroBusq = '';
      if (inputBuscar) {
        inputBuscar.value = '';
        inputBuscar.focus();
      }
      if (btnLimpiar) btnLimpiar.hidden = true;
      renderGrid();
    });

    /* Atajos de teclado: "/" para enfocar buscador */
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && Router.estaEn('ventas') &&
          document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        inputBuscar?.focus();
      }
      /* Escape limpia el buscador */
      if (e.key === 'Escape' && _filtroBusq && Router.estaEn('ventas')) {
        _filtroBusq = '';
        if (inputBuscar) inputBuscar.value = '';
        if (btnLimpiar)  btnLimpiar.hidden = true;
        renderGrid();
      }
    });

    /* Botón "Confirmar venta" */
    document.getElementById('btn-confirmar-venta')
      ?.addEventListener('click', _confirmarVenta);

    /* Botón "Cancelar cobro" → regresar a ventas */
    document.getElementById('btn-cancelar-cobro')
      ?.addEventListener('click', () => Router.ir('ventas'));

    /* Escuchar cambios de productos para re-renderizar el grid */
    Utils.Canal.escuchar('producto:cambio', () => {
      if (Router.estaEn('ventas')) renderGrid();
    });

    /* Escuchar nuevas ventas desde otras pestañas (no debería pasar
       en modo cajera única, pero por robustez) */
    Utils.Canal.escuchar('venta:nueva', () => {
      /* No hacer nada en la cajera, el dashboard es quien reacciona */
    });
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

  /** Retorna una copia del carrito (para uso externo) */
  function getCarrito() {
    return { ..._carrito };
  }

  /** Retorna el total actual del carrito (para uso externo) */
  function getTotal() {
    return _calcularTotal();
  }


  /* ─────────────────────────────────────────────────────────
     API PÚBLICA
  ───────────────────────────────────────────────────────── */
  return {
    init,
    renderGrid,
    renderCobro,
    getCarrito,
    getTotal,
  };

})();

window.VentasModule = VentasModule;
