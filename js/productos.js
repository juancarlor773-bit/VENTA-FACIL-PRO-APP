/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — productos.js
   Gestión completa del catálogo de productos.

   Responsabilidades:
     - Renderizar lista de productos
     - Abrir modal de nuevo/editar producto
     - Guardar, editar y desactivar productos
     - Control de inventario (stock + stockMinimo)
     - Buscador en tiempo real
     - Emitir eventos al canal cuando hay cambios
═══════════════════════════════════════════════════════════ */

const ProductosModule = (() => {
  'use strict';

  /* ─────────────────────────────────────────────────────────
     ESTADO INTERNO
  ───────────────────────────────────────────────────────── */
  let _editandoId  = null;   /* ID del producto en edición (null = nuevo) */
  let _filtroBusq  = '';     /* Texto del buscador */
  let _inicializado = false;


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN DE LA VISTA
  ───────────────────────────────────────────────────────── */
  function init() {
    if (!_inicializado) {
      _bindEventos();
      _inicializado = true;
    }
    renderLista();
  }


  /* ─────────────────────────────────────────────────────────
     RENDER — Lista de productos
  ───────────────────────────────────────────────────────── */
  function renderLista() {
    const todos     = DB.Productos.todos();
    const busqueda  = _filtroBusq.toLowerCase().trim();

    /* Filtrar por búsqueda */
    const filtrados = busqueda
      ? todos.filter(p =>
          p.nombre.toLowerCase().includes(busqueda) ||
          (p.categoria || '').toLowerCase().includes(busqueda)
        )
      : todos;

    /* Separar activos e inactivos */
    const activos   = filtrados.filter(p => p.activo !== false);
    const inactivos = filtrados.filter(p => p.activo === false);

    const lista  = document.getElementById('productos-lista');
    const empty  = document.getElementById('productos-empty');
    if (!lista) return;

    if (activos.length === 0 && inactivos.length === 0) {
      lista.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }

    if (empty) empty.hidden = true;

    /* Renderizar activos primero, inactivos al final con estilo desactivado */
    lista.innerHTML = [
      ...activos.map(p => _renderItem(p, false)),
      ...(inactivos.length > 0
        ? [`<li class="lista-seccion-label">Desactivados (${inactivos.length})</li>`]
        : []),
      ...inactivos.map(p => _renderItem(p, true)),
    ].join('');

    /* Bind de acciones en cada item */
    _bindItemAcciones(lista);
  }

  /** Genera el HTML de un item de producto */
  function _renderItem(p, inactivo = false) {
    const margen     = DB.Productos.calcularMargen(p);
    const utilidad   = DB.Productos.calcularUtilidad(p);
    const stockBadge = Utils.Stock.badge(p);
    const nivelStock = Utils.Stock.nivel(p);

    const claseItem = [
      'lista-item',
      'lista-item--producto',
      inactivo ? 'lista-item--inactivo' : '',
      nivelStock === 'agotado' ? 'lista-item--agotado' : '',
    ].filter(Boolean).join(' ');

    const claseMargen = margen >= 30
      ? 'lista-item__margen'
      : 'lista-item__margen lista-item__margen--bajo';

    return `
      <li class="${claseItem}" data-producto-id="${p.id}">
        <span class="lista-item__emoji">${p.emoji || '📦'}</span>

        <div class="lista-item__info">
          <span class="lista-item__nombre">${_escapar(p.nombre)}</span>
          <div class="lista-item__meta">
            <span class="lista-item__detalle">
              ${p.unidad ? `<span class="unidad-badge">${p.unidad}</span>` : ''}
              Costo: ${Utils.Fmt.precio(p.costo)}
              · Ganancia: ${Utils.Fmt.precio(utilidad)}
            </span>
            ${stockBadge}
          </div>
        </div>

        <div class="lista-item__derecha">
          <span class="lista-item__precio">${Utils.Fmt.precio(p.precio)}</span>
          <span class="${claseMargen}">${margen.toFixed(0)}%</span>
        </div>

        <div class="lista-item__acciones">
          <button
            class="lista-item__btn"
            data-accion="editar"
            data-id="${p.id}"
            aria-label="Editar ${_escapar(p.nombre)}"
            title="Editar"
          >✏️</button>
          ${inactivo
            ? `<button class="lista-item__btn" data-accion="activar" data-id="${p.id}"
                aria-label="Activar ${_escapar(p.nombre)}" title="Activar">✅</button>`
            : `<button class="lista-item__btn lista-item__btn--danger" data-accion="desactivar" data-id="${p.id}"
                aria-label="Desactivar ${_escapar(p.nombre)}" title="Desactivar">🗑️</button>`
          }
        </div>
      </li>
    `;
  }

  /** Enlaza los eventos de acción en los botones de la lista */
  function _bindItemAcciones(lista) {
    lista.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-accion]');
      if (!btn) return;

      const accion = btn.dataset.accion;
      const id     = btn.dataset.id;

      switch (accion) {
        case 'editar':
          abrirModalEditar(id);
          break;

        case 'desactivar': {
          const prod = DB.Productos.porId(id);
          if (!prod) return;
          const ok = await Utils.Confirm.mostrar(
            `¿Desactivar "${prod.nombre}"? Ya no aparecerá en ventas pero se conserva el historial.`,
            'Desactivar producto'
          );
          if (ok) {
            DB.Productos.desactivar(id);
            Utils.Toast.ok(`"${prod.nombre}" desactivado`);
            Utils.Canal.emitir('producto:cambio', { accion: 'desactivar', id });
            renderLista();
          }
          break;
        }

        case 'activar': {
          const prod = DB.Productos.porId(id);
          if (!prod) return;
          DB.Productos.actualizar(id, { activo: true });
          Utils.Toast.ok(`"${prod.nombre}" activado`);
          Utils.Canal.emitir('producto:cambio', { accion: 'activar', id });
          renderLista();
          break;
        }
      }
    }, { once: false });
  }


  /* ─────────────────────────────────────────────────────────
     MODAL — Nuevo / Editar producto
  ───────────────────────────────────────────────────────── */

  /** Abre el modal para crear un producto nuevo */
  function abrirModalNuevo() {
    _editandoId = null;
    _limpiarModal();
    document.getElementById('modal-producto-titulo').textContent = 'Nuevo Producto';

    const preview = document.getElementById('p-emoji-preview');
    if (preview) preview.textContent = '📦';

    const inputHidden = document.getElementById('p-emoji');
    if (inputHidden) inputHidden.value = '📦';

    Utils.Modal.abrir('modal-producto');
  }

  /** Abre el modal para editar un producto existente */
  function abrirModalEditar(id) {
    const prod = DB.Productos.porId(id);
    if (!prod) return;

    _editandoId = id;
    _limpiarModal();
    document.getElementById('modal-producto-titulo').textContent = 'Editar Producto';

    /* Rellenar campos */
    _setVal('p-id',        prod.id);
    _setVal('p-nombre',    prod.nombre    || '');
    _setVal('p-precio',    prod.precio    ?? '');
    _setVal('p-costo',     prod.costo     ?? '');
    _setVal('p-unidad',    prod.unidad    || 'pza');
    _setVal('p-categoria', prod.categoria || '');
    _setVal('p-stock',     prod.stock     ?? '');
    _setVal('p-stock-min', prod.stockMinimo ?? '');

    /* Sincronizar preview del emoji */
    const preview = document.getElementById('p-emoji-preview');
    if (preview) preview.textContent = prod.emoji || '📦';

    /* Sincronizar selector de unidad */
    _activarUnidad(prod.unidad || 'pza');

    Utils.Modal.abrir('modal-producto');
  }

  /** Guarda el producto (nuevo o edición) */
  function _guardarProducto() {
    /* Leer valores */
    const datos = {
      emoji:       document.getElementById('p-emoji')?.value.trim()     || '📦',
      nombre:      document.getElementById('p-nombre')?.value.trim()    || '',
      precio:      document.getElementById('p-precio')?.value           || '',
      costo:       document.getElementById('p-costo')?.value            || '0',
      unidad:      document.getElementById('p-unidad')?.value           || 'pza',
      categoria:   document.getElementById('p-categoria')?.value        || '',
      stock:       document.getElementById('p-stock')?.value,
      stockMinimo: document.getElementById('p-stock-min')?.value,
    };

    /* Validación */
    let hayError = false;

    if (!Utils.Val.requerido(datos.nombre)) {
      Utils.Val.marcarError('p-nombre', 'El nombre es requerido');
      hayError = true;
    }
    if (!Utils.Val.numPositivo(datos.precio)) {
      Utils.Val.marcarError('p-precio', 'Ingresa un precio válido');
      hayError = true;
    }
    if (hayError) return;

    /* Normalizar stock: si viene vacío = sin control */
    const stockVal    = datos.stock    !== '' ? parseFloat(datos.stock)    : null;
    const stockMinVal = datos.stockMinimo !== '' ? parseFloat(datos.stockMinimo) : 0;

    const payload = {
      emoji:        datos.emoji,
      nombre:       datos.nombre,
      precio:       parseFloat(datos.precio),
      costo:        parseFloat(datos.costo) || 0,
      unidad:       datos.unidad,
      categoria:    datos.categoria,
      stock:        stockVal,
      stockMinimo:  stockMinVal,
    };

    if (_editandoId) {
      /* Editar existente */
      DB.Productos.actualizar(_editandoId, payload);
      Utils.Toast.ok(`"${payload.nombre}" actualizado ✅`);
      Utils.Canal.emitir('producto:cambio', { accion: 'editar', id: _editandoId });
    } else {
      /* Crear nuevo */
      const nuevo = DB.Productos.crear(payload);
      if (!nuevo) {
        Utils.Toast.error('No se pudo crear el producto.');
        return;
      }
      Utils.Toast.ok(`"${payload.nombre}" agregado ✅`);
      Utils.Canal.emitir('producto:cambio', { accion: 'crear', id: nuevo.id });
    }

    Utils.Modal.cerrar('modal-producto');
    renderLista();

    /* Si el módulo de ventas está cargado, actualizar el grid de botones */
    if (typeof VentasModule !== 'undefined') VentasModule.renderGrid();
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS DE LA VISTA
  ───────────────────────────────────────────────────────── */
  function _bindEventos() {

    /* Botón "nuevo producto" en el header */
    document.getElementById('btn-nuevo-producto')
      ?.addEventListener('click', abrirModalNuevo);

    /* Botón "nuevo producto" en estado vacío */
    document.getElementById('btn-nuevo-producto-empty')
      ?.addEventListener('click', abrirModalNuevo);

    /* Guardar desde el modal */
    document.getElementById('btn-guardar-producto')
      ?.addEventListener('click', _guardarProducto);

    /* Buscador */
    const inputBuscar = document.getElementById('productos-buscar');
    inputBuscar?.addEventListener('input', (e) => {
      _filtroBusq = e.target.value;
      renderLista();
    });

    /* Enter en el modal guarda el producto */
    document.getElementById('modal-producto')
      ?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.tagName !== 'SELECT') {
          e.preventDefault();
          _guardarProducto();
        }
      });

    /* Selector de unidad */
    document.getElementById('unidad-selector')
      ?.addEventListener('click', (e) => {
        const btn = e.target.closest('.unidad-btn');
        if (!btn) return;
        _activarUnidad(btn.dataset.unidad);
      });

    /* Escuchar cambios de otros módulos para re-renderizar */
    Utils.Canal.escuchar('producto:cambio', () => {
      if (Router.estaEn('productos')) renderLista();
    });
  }


  /* ─────────────────────────────────────────────────────────
     HELPERS PRIVADOS
  ───────────────────────────────────────────────────────── */

  function _limpiarModal() {
    ['p-id','p-nombre','p-precio','p-costo',
     'p-categoria','p-stock','p-stock-min'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    /* Reset unidad a pza */
    _setVal('p-unidad', 'pza');
    _activarUnidad('pza');
    Utils.Val.limpiarTodos(document.getElementById('modal-producto'));
  }

  /** Activa visualmente un botón de unidad y actualiza el input hidden */
  function _activarUnidad(unidad) {
    const selector = document.getElementById('unidad-selector');
    if (!selector) return;

    selector.querySelectorAll('.unidad-btn').forEach(b => {
      b.classList.toggle('unidad-btn--active', b.dataset.unidad === unidad);
    });

    _setVal('p-unidad', unidad);

    /* Actualizar hint del precio */
    const hint = document.getElementById('p-precio-label');
    if (hint) hint.textContent = `(por ${unidad})`;
  }

  function _setVal(id, valor) {
    const el = document.getElementById(id);
    if (el) el.value = valor ?? '';
  }

  /** Escapa caracteres HTML para evitar XSS */
  function _escapar(str) {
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
    renderLista,
    abrirModalNuevo,
    abrirModalEditar,
  };

})();

window.ProductosModule = ProductosModule;
