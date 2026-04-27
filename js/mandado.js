/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — mandado.js
   Registro de compras y costos del negocio.

   Responsabilidades:
     - Renderizar lista de gastos
     - Abrir modal de nuevo gasto
     - Guardar gasto y actualizar costo del producto relacionado
     - Mostrar resumen (hoy / semana)
     - Poblar el select de productos en el modal
     - Emitir eventos al canal
═══════════════════════════════════════════════════════════ */

const MandadoModule = (() => {
  'use strict';

  let _inicializado = false;


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN
  ───────────────────────────────────────────────────────── */
  function init() {
    if (!_inicializado) {
      _bindEventos();
      _inicializado = true;
    }
    renderLista();
    _actualizarResumen();
  }


  /* ─────────────────────────────────────────────────────────
     RENDER — Lista de gastos
  ───────────────────────────────────────────────────────── */
  function renderLista() {
    const gastos = DB.Gastos.todos();
    const lista  = document.getElementById('mandado-lista');
    const empty  = document.getElementById('mandado-empty');
    if (!lista) return;

    if (gastos.length === 0) {
      lista.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }

    if (empty) empty.hidden = true;

    /* Agrupar por día para separadores visuales */
    const porDia = _agruparPorDia(gastos);

    lista.innerHTML = Object.entries(porDia).map(([dia, items]) => {
      const totalDia = items.reduce((s, g) => s + g.monto, 0);
      return `
        <li class="lista-grupo">
          <div class="lista-grupo__header">
            <span class="lista-grupo__fecha">${_labelDia(dia)}</span>
            <span class="lista-grupo__total">${Utils.Fmt.precio(totalDia)}</span>
          </div>
          <ul class="lista-grupo__items">
            ${items.map(g => _renderItem(g)).join('')}
          </ul>
        </li>
      `;
    }).join('');

    /* Bind de eliminar en cada item */
    lista.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-accion="eliminar-gasto"]');
      if (!btn) return;
      const id = btn.dataset.id;
      const ok = await Utils.Confirm.mostrar(
        '¿Eliminar este gasto del registro?',
        'Eliminar gasto'
      );
      if (ok) {
        DB.Gastos.eliminar(id);
        Utils.Toast.ok('Gasto eliminado');
        Utils.Canal.emitir('gasto:nuevo', { accion: 'eliminar', id });
        renderLista();
        _actualizarResumen();
      }
    }, { once: false });
  }

  /** HTML de un item de gasto */
  function _renderItem(g) {
    const tieneProducto = g.productoId && g.productoNom;
    return `
      <li class="lista-item lista-item--gasto">
        <span class="lista-item__emoji">🛍️</span>
        <div class="lista-item__info">
          <span class="lista-item__nombre">${_esc(g.descripcion)}</span>
          <span class="lista-item__detalle">
            ${tieneProducto ? `📦 ${_esc(g.productoNom)} · ` : ''}
            ${g.cantidad > 1
              ? `${g.cantidad} uds · ${Utils.Fmt.precio(g.costoUnit)}/u`
              : Utils.Fmt.hora(g.fecha)
            }
          </span>
        </div>
        <span class="lista-item__precio lista-item__precio--gasto">
          −${Utils.Fmt.precio(g.monto)}
        </span>
        <div class="lista-item__acciones">
          <button
            class="lista-item__btn lista-item__btn--danger"
            data-accion="eliminar-gasto"
            data-id="${g.id}"
            aria-label="Eliminar gasto"
            title="Eliminar"
          >🗑️</button>
        </div>
      </li>
    `;
  }


  /* ─────────────────────────────────────────────────────────
     RESUMEN — Hoy y semana
  ───────────────────────────────────────────────────────── */
  function _actualizarResumen() {
    const hoy    = DB.Gastos.delDia();
    const semana = DB.Gastos.ultimosDias(7);

    const totalHoy    = DB.Gastos.sumarMonto(hoy);
    const totalSemana = DB.Gastos.sumarMonto(semana);

    Utils.DOM.texto('mandado-hoy',    Utils.Fmt.precio(totalHoy));
    Utils.DOM.texto('mandado-semana', Utils.Fmt.precio(totalSemana));
  }


  /* ─────────────────────────────────────────────────────────
     MODAL — Nuevo gasto
  ───────────────────────────────────────────────────────── */
  function abrirModalNuevo() {
    _limpiarModal();
    _poblarSelectProductos();

    /* Fecha de hoy por defecto */
    const inputFecha = document.getElementById('g-fecha');
    if (inputFecha) inputFecha.value = Utils.Fmt.hoyISO();

    Utils.Modal.abrir('modal-gasto');
  }

  /** Rellena el select de productos relacionados */
  function _poblarSelectProductos() {
    const select = document.getElementById('g-producto-rel');
    if (!select) return;

    const productos = DB.Productos.activos();

    /* Mantener opción vacía y agregar productos */
    select.innerHTML = `<option value="">— No asociar —</option>` +
      productos.map(p =>
        `<option value="${p.id}">${p.emoji || '📦'} ${_esc(p.nombre)}</option>`
      ).join('');
  }

  /** Guarda el gasto */
  function _guardarGasto() {
    const descripcion = document.getElementById('g-descripcion')?.value.trim() || '';
    const monto       = document.getElementById('g-monto')?.value       || '';
    const cantidad    = document.getElementById('g-cantidad')?.value     || '1';
    const productoId  = document.getElementById('g-producto-rel')?.value || '';
    const fecha       = document.getElementById('g-fecha')?.value        || '';

    /* Validación */
    let hayError = false;

    if (!Utils.Val.requerido(descripcion)) {
      Utils.Val.marcarError('g-descripcion', 'Describe qué compraste');
      hayError = true;
    }
    if (!Utils.Val.numPositivo(monto) || parseFloat(monto) === 0) {
      Utils.Val.marcarError('g-monto', 'Ingresa un monto válido');
      hayError = true;
    }
    if (hayError) return;

    const gasto = DB.Gastos.crear({
      descripcion,
      monto:      parseFloat(monto),
      cantidad:   parseFloat(cantidad) || 1,
      productoId,
      fecha,
    });

    if (!gasto) {
      Utils.Toast.error('No se pudo registrar el gasto.');
      return;
    }

    /* Si tiene producto relacionado, informar del costo actualizado */
    if (gasto.productoId && gasto.productoNom) {
      Utils.Toast.ok(
        `Gasto registrado · Costo de "${gasto.productoNom}" actualizado a ${Utils.Fmt.precio(gasto.costoUnit)}/u`
      );
    } else {
      Utils.Toast.ok('Gasto registrado ✅');
    }

    Utils.Canal.emitir('gasto:nuevo', { gasto });
    Utils.Modal.cerrar('modal-gasto');
    renderLista();
    _actualizarResumen();
  }


  /* ─────────────────────────────────────────────────────────
     EVENTOS
  ───────────────────────────────────────────────────────── */
  function _bindEventos() {

    document.getElementById('btn-nuevo-gasto')
      ?.addEventListener('click', abrirModalNuevo);

    document.getElementById('btn-guardar-gasto')
      ?.addEventListener('click', _guardarGasto);

    /* Enter en el modal guarda */
    document.getElementById('modal-gasto')
      ?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.tagName !== 'SELECT') {
          e.preventDefault();
          _guardarGasto();
        }
      });

    /* Calcular costo unitario automáticamente al cambiar monto o cantidad */
    const inputMonto    = document.getElementById('g-monto');
    const inputCantidad = document.getElementById('g-cantidad');

    const _calcularCostoUnit = () => {
      const monto    = parseFloat(inputMonto?.value)    || 0;
      const cantidad = parseFloat(inputCantidad?.value) || 0;

      const preview     = document.getElementById('g-costo-preview');
      const previewTxt  = document.getElementById('g-costo-preview-texto');
      const productoSel = document.getElementById('g-producto-rel')?.value;

      if (monto > 0 && cantidad > 0) {
        const costoUnit   = monto / cantidad;
        const prod        = productoSel ? DB.Productos.porId(productoSel) : null;
        const unidad      = prod?.unidad || 'ud';

        if (previewTxt) {
          previewTxt.textContent =
            `Costo unitario: ${Utils.Fmt.precio(costoUnit)} / ${unidad}` +
            (prod ? ` → Se actualizará en "${prod.nombre}"` : '');
        }
        if (preview) preview.hidden = false;

        /* Alerta si el costo unitario es mayor o igual al precio de venta */
        if (prod && prod.precio > 0 && costoUnit >= prod.precio) {
          previewTxt.textContent += ` ⚠️ ¡El costo ($${costoUnit.toFixed(2)}) es mayor al precio de venta ($${prod.precio})!`;
          previewTxt.style.color = 'var(--color-danger)';
        } else {
          previewTxt.style.color = 'var(--color-primary)';
        }
      } else if (monto > 0) {
        /* Solo monto sin cantidad = costo total sin unitario */
        if (previewTxt) previewTxt.textContent = `Total gastado: ${Utils.Fmt.precio(monto)} (sin costo unitario)`;
        if (preview) preview.hidden = false;
      } else {
        if (preview) preview.hidden = true;
      }
    };

    inputMonto?.addEventListener('input',    _calcularCostoUnit);
    inputCantidad?.addEventListener('input', _calcularCostoUnit);

    /* También recalcular al cambiar el producto relacionado */
    document.getElementById('g-producto-rel')
      ?.addEventListener('change', _calcularCostoUnit);

    /* Escuchar canal */
    Utils.Canal.escuchar('gasto:nuevo', () => {
      if (Router.estaEn('mandado')) {
        renderLista();
        _actualizarResumen();
      }
    });
  }


  /* ─────────────────────────────────────────────────────────
     HELPERS
  ───────────────────────────────────────────────────────── */

  function _limpiarModal() {
    ['g-descripcion','g-monto','g-cantidad','g-producto-rel','g-fecha']
      .forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
    /* Ocultar preview */
    const preview = document.getElementById('g-costo-preview');
    if (preview) preview.hidden = true;
    const hint = document.getElementById('g-costo-unit-hint');
    if (hint) hint.textContent = '';
    Utils.Val.limpiarTodos(document.getElementById('modal-gasto'));
  }

  /** Agrupa array de gastos por fechaDia */
  function _agruparPorDia(gastos) {
    return gastos.reduce((acc, g) => {
      const dia = g.fechaDia || g.fecha?.slice(0, 10) || 'sin-fecha';
      if (!acc[dia]) acc[dia] = [];
      acc[dia].push(g);
      return acc;
    }, {});
  }

  /** Etiqueta legible para un día ("Hoy", "Ayer", "Lun 22 abr") */
  function _labelDia(fechaISO) {
    const hoy  = Utils.Fmt.hoyISO();
    const ayer = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (fechaISO === hoy)  return 'Hoy';
    if (fechaISO === ayer) return 'Ayer';
    return Utils.Fmt.fechaCorta(fechaISO + 'T12:00:00');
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
    renderLista,
    abrirModalNuevo,
  };

})();

window.MandadoModule = MandadoModule;
