/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — db.js
   Capa de datos: localStorage como fuente principal.
   Toda la app lee y escribe SOLO a través de este módulo.

   Estructura de datos:
   ─────────────────────────────────────────────────────────
   vf_config      → {}           Configuración del negocio
   vf_productos   → []           Catálogo de productos
   vf_ventas      → []           Historial de ventas
   vf_gastos      → []           Registro de compras/mandado
   ─────────────────────────────────────────────────────────
   Convención de IDs: timestamp + random  → "1714000000000_a3f2"
   Convención de fechas: ISO 8601         → "2024-04-25T10:30:00.000Z"
═══════════════════════════════════════════════════════════ */

const DB = (() => {

  /* ─────────────────────────────────────────────────────────
     CONSTANTES INTERNAS
  ───────────────────────────────────────────────────────── */
  const KEYS = {
    CONFIG:    'vf_config',
    PRODUCTOS: 'vf_productos',
    VENTAS:    'vf_ventas',
    GASTOS:    'vf_gastos',
  };

  const VERSION = '1.0.0';


  /* ─────────────────────────────────────────────────────────
     UTILIDADES INTERNAS
  ───────────────────────────────────────────────────────── */

  /** Genera un ID único: timestamp + sufijo aleatorio */
  function _generarId() {
    return `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  /** Lee y parsea JSON de localStorage. Retorna `fallback` si falla. */
  function _leer(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? JSON.parse(raw) : fallback;
    } catch (e) {
      console.error(`[DB] Error leyendo "${key}":`, e);
      return fallback;
    }
  }

  /** Serializa y guarda en localStorage. Retorna true si éxito. */
  function _guardar(key, valor) {
    try {
      localStorage.setItem(key, JSON.stringify(valor));
      return true;
    } catch (e) {
      /* Puede fallar si el storage está lleno (raro, pero posible) */
      console.error(`[DB] Error guardando "${key}":`, e);
      return false;
    }
  }

  /** Retorna fecha actual en formato ISO */
  function _ahora() {
    return new Date().toISOString();
  }

  /** Retorna "YYYY-MM-DD" en hora LOCAL (no UTC) de una fecha dada o de hoy */
  function _soloFecha(isoString) {
    const d = isoString ? new Date(isoString) : new Date();
    /* Usar getFullYear/Month/Date para obtener la fecha LOCAL,
       NO toISOString() que devuelve UTC y puede dar el día incorrecto */
    const y  = d.getFullYear();
    const m  = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }


  /* ─────────────────────────────────────────────────────────
     INICIALIZACIÓN
  ───────────────────────────────────────────────────────── */

  /**
   * Inicializa la base de datos.
   * Crea las colecciones vacías si no existen.
   * Se llama una vez al arrancar la app.
   */
  function init() {
    if (!localStorage.getItem(KEYS.CONFIG)) {
      _guardar(KEYS.CONFIG, {
        version:   VERSION,
        nombre:    '',
        moneda:    'MXN',
        telefono:  '',
        creadoEn:  _ahora(),
      });
    }
    if (!localStorage.getItem(KEYS.PRODUCTOS)) _guardar(KEYS.PRODUCTOS, []);
    if (!localStorage.getItem(KEYS.VENTAS))    _guardar(KEYS.VENTAS,    []);
    if (!localStorage.getItem(KEYS.GASTOS))    _guardar(KEYS.GASTOS,    []);

    /* Migración: recalcular fechaDia en hora LOCAL para ventas y gastos
       que pudieron haberse guardado con fechaDia en UTC */
    _migrarFechas();

    console.info('[DB] Inicializado correctamente. Versión:', VERSION);
  }

  /**
   * Recalcula fechaDia en hora local para todos los registros.
   * Corre una sola vez — si ya está correcto no hace nada.
   */
  function _migrarFechas() {
    try {
      /* Ventas */
      const ventas = _leer(KEYS.VENTAS, []);
      let ventasCambiadas = false;
      ventas.forEach(v => {
        const correcto = _soloFecha(v.fecha);
        if (v.fechaDia !== correcto) {
          v.fechaDia = correcto;
          ventasCambiadas = true;
        }
      });
      if (ventasCambiadas) {
        _guardar(KEYS.VENTAS, ventas);
        console.info('[DB] Migración: fechaDia de ventas corregida a hora local.');
      }

      /* Gastos */
      const gastos = _leer(KEYS.GASTOS, []);
      let gastosCambiados = false;
      gastos.forEach(g => {
        const correcto = _soloFecha(g.fecha);
        if (g.fechaDia !== correcto) {
          g.fechaDia = correcto;
          gastosCambiados = true;
        }
      });
      if (gastosCambiados) {
        _guardar(KEYS.GASTOS, gastos);
        console.info('[DB] Migración: fechaDia de gastos corregida a hora local.');
      }
    } catch (e) {
      console.warn('[DB] Error en migración de fechas:', e);
    }
  }


  /* ─────────────────────────────────────────────────────────
     MÓDULO: CONFIGURACIÓN
  ───────────────────────────────────────────────────────── */
  const Config = {

    /** Retorna el objeto de configuración completo */
    obtener() {
      return _leer(KEYS.CONFIG, {
        version:  VERSION,
        nombre:   '',
        moneda:   'MXN',
        telefono: '',
      });
    },

    /** Guarda cambios parciales en la config (merge) */
    guardar(cambios) {
      const actual = Config.obtener();
      const nueva  = { ...actual, ...cambios, actualizadoEn: _ahora() };
      return _guardar(KEYS.CONFIG, nueva);
    },

    /** Retorna el símbolo de moneda según config */
    simboloMoneda() {
      const monedas = {
        MXN: '$', USD: '$', COP: '$',
        ARS: '$', GTQ: 'Q',
      };
      return monedas[Config.obtener().moneda] || '$';
    },

    /** Formatea un número como precio según moneda configurada */
    formatearPrecio(numero) {
      const cfg = Config.obtener();
      try {
        return new Intl.NumberFormat('es-MX', {
          style:    'currency',
          currency: cfg.moneda || 'MXN',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(numero || 0);
      } catch {
        return `$${(numero || 0).toFixed(2)}`;
      }
    },
  };


  /* ─────────────────────────────────────────────────────────
     MÓDULO: PRODUCTOS
  ───────────────────────────────────────────────────────── */

  /* ─────────────────────────────────────────────────────────
     UNIDADES DE MEDIDA
  ───────────────────────────────────────────────────────── */
  const _UNIDAD_SINGULAR = {
    pza: 'pza', kg: 'kg', g: 'g', lt: 'lt',
    ml: 'ml', manojo: 'manojo', docena: 'docena', caja: 'caja',
  };
  const _UNIDAD_PLURAL = {
    pza: 'pzas', kg: 'kg', g: 'g', lt: 'lts',
    ml: 'ml', manojo: 'manojos', docena: 'docenas', caja: 'cajas',
  };

  /**
   * Estructura de un producto:
   * {
   *   id:         string     — ID único
   *   nombre:     string     — Nombre del producto
   *   emoji:      string     — Emoji representativo (default "📦")
   *   precio:     number     — Precio de venta por unidad/kg/lt
   *   costo:      number     — Costo unitario (puede ser 0)
   *   unidad:     string     — 'pza'|'kg'|'g'|'lt'|'ml'|'manojo'|'docena'|'caja'
   *   fraccion:   boolean    — true si acepta decimales (kg, g, lt, ml)
   *   categoria:  string     — Categoría (opcional)
   *   activo:     boolean    — Si aparece en el grid de ventas
   *   creadoEn:   string     — ISO fecha creación
   *   editadoEn:  string     — ISO fecha última edición
   * }
   */
  const Productos = {

    /** Retorna todos los productos */
    todos() {
      return _leer(KEYS.PRODUCTOS, []);
    },

    /** Retorna solo productos activos, ordenados por nombre */
    activos() {
      return Productos.todos()
        .filter(p => p.activo !== false)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    },

    /** Busca un producto por ID. Retorna undefined si no existe. */
    porId(id) {
      return Productos.todos().find(p => p.id === id);
    },

    /**
     * Crea un nuevo producto.
     * @param {Object} datos — { nombre, emoji, precio, costo, unidad, categoria }
     * @returns {Object|null} El producto creado, o null si falla.
     */
    crear(datos) {
      if (!datos.nombre || !datos.nombre.trim()) {
        console.warn('[DB] Producto sin nombre, no se crea.');
        return null;
      }
      if (isNaN(parseFloat(datos.precio)) || parseFloat(datos.precio) < 0) {
        console.warn('[DB] Precio inválido, no se crea producto.');
        return null;
      }

      const unidad   = datos.unidad || 'pza';
      const fraccion = ['kg','g','lt','ml'].includes(unidad);

      const nuevo = {
        id:        _generarId(),
        nombre:    datos.nombre.trim(),
        emoji:     datos.emoji   || '📦',
        precio:    parseFloat(datos.precio)  || 0,
        costo:     parseFloat(datos.costo)   || 0,
        unidad,
        fraccion,
        categoria: datos.categoria || '',
        activo:    true,
        creadoEn:  _ahora(),
        editadoEn: _ahora(),
      };

      const lista = Productos.todos();
      lista.push(nuevo);
      _guardar(KEYS.PRODUCTOS, lista);
      return nuevo;
    },

    /**
     * Actualiza un producto existente.
     * @param {string} id — ID del producto
     * @param {Object} cambios — Campos a actualizar
     * @returns {Object|null} El producto actualizado, o null si no existe.
     */
    actualizar(id, cambios) {
      const lista = Productos.todos();
      const idx   = lista.findIndex(p => p.id === id);
      if (idx === -1) {
        console.warn(`[DB] Producto ${id} no encontrado.`);
        return null;
      }

      lista[idx] = {
        ...lista[idx],
        ...cambios,
        id,                       // El ID nunca cambia
        editadoEn: _ahora(),
      };

      /* Normalizar tipos */
      if (cambios.precio  !== undefined) lista[idx].precio  = parseFloat(cambios.precio) || 0;
      if (cambios.costo   !== undefined) lista[idx].costo   = parseFloat(cambios.costo)  || 0;
      if (cambios.unidad  !== undefined) {
        lista[idx].fraccion = ['kg','g','lt','ml'].includes(cambios.unidad);
      }

      _guardar(KEYS.PRODUCTOS, lista);
      return lista[idx];
    },

    /**
     * Desactiva un producto (soft delete).
     * No se borra para mantener integridad en ventas históricas.
     */
    desactivar(id) {
      return Productos.actualizar(id, { activo: false });
    },

    /**
     * Elimina un producto permanentemente.
     * Úsalo solo si el producto nunca tuvo ventas.
     */
    eliminar(id) {
      const lista = Productos.todos().filter(p => p.id !== id);
      return _guardar(KEYS.PRODUCTOS, lista);
    },

    /** Calcula el margen de ganancia de un producto (%) */
    calcularMargen(producto) {
      if (!producto.precio || producto.precio === 0) return 0;
      return ((producto.precio - producto.costo) / producto.precio) * 100;
    },

    /** Calcula la utilidad unitaria de un producto */
    calcularUtilidad(producto) {
      return (producto.precio || 0) - (producto.costo || 0);
    },

    /**
     * Formatea una cantidad con su unidad.
     * Ej: (1.5, 'kg') → "1.500 kg"
     *     (3,   'pza') → "3 pzas"
     *     (1,   'pza') → "1 pza"
     */
    formatearCantidad(cantidad, unidad) {
      const u = unidad || 'pza';
      const esFraccion = ['kg','g','lt','ml'].includes(u);
      const num = esFraccion
        ? Number(cantidad).toFixed(3).replace(/\.?0+$/, '') + ' ' + u
        : `${cantidad} ${cantidad === 1 ? _UNIDAD_SINGULAR[u] || u : _UNIDAD_PLURAL[u] || u}`;
      return num;
    },

    /** Etiqueta del precio según unidad: "$25/kg", "$18/pza" */
    etiquetaPrecio(producto) {
      const u = producto.unidad || 'pza';
      return `${DB.Config.formatearPrecio(producto.precio)}/${u}`;
    },
  };


  /* ─────────────────────────────────────────────────────────
     MÓDULO: VENTAS
  ───────────────────────────────────────────────────────── */

  /**
   * Estructura de una venta:
   * {
   *   id:          string   — ID único
   *   fecha:       string   — ISO fecha/hora de la venta
   *   fechaDia:    string   — "YYYY-MM-DD" para filtros rápidos
   *   items:       Array    — Lista de productos vendidos
   *     [{
   *       productoId:   string
   *       nombre:       string   (snapshot al momento de venta)
   *       emoji:        string
   *       precio:       number
   *       costo:        number
   *       cantidad:     number
   *       subtotal:     number  (precio * cantidad)
   *       utilidad:     number  ((precio - costo) * cantidad)
   *     }]
   *   total:       number   — Suma de subtotales
   *   costoTotal:  number   — Suma de costos
   *   utilidad:   number   — total - costoTotal
   *   margen:      number   — (utilidad / total) * 100
   * }
   */
  const Ventas = {

    /** Retorna todas las ventas, más recientes primero */
    todas() {
      return _leer(KEYS.VENTAS, [])
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    },

    /** Busca una venta por ID */
    porId(id) {
      return _leer(KEYS.VENTAS, []).find(v => v.id === id);
    },

    /** Ventas de un día específico ("YYYY-MM-DD") o de hoy si no se pasa */
    delDia(fecha) {
      const dia = fecha || _soloFecha();
      return _leer(KEYS.VENTAS, []).filter(v => v.fechaDia === dia);
    },

    /** Ventas entre dos fechas ISO */
    delPeriodo(desdeISO, hastaISO) {
      const desde = new Date(desdeISO);
      const hasta = new Date(hastaISO);
      return _leer(KEYS.VENTAS, []).filter(v => {
        /* Usar fechaDia si existe (más confiable que fecha ISO) */
        if (v.fechaDia) {
          const [y, m, d] = v.fechaDia.split('-').map(Number);
          const fechaLocal = new Date(y, m - 1, d, 12, 0, 0);
          return fechaLocal >= desde && fechaLocal <= hasta;
        }
        const f = new Date(v.fecha);
        return f >= desde && f <= hasta;
      });
    },

    /** Ventas de los últimos N días */
    ultimosDias(n) {
      const hasta = new Date();
      const desde = new Date();
      desde.setDate(desde.getDate() - (n - 1));
      desde.setHours(0, 0, 0, 0);
      return Ventas.delPeriodo(desde.toISOString(), hasta.toISOString());
    },

    /**
     * Registra una venta nueva.
     * @param {Array} items — [{ productoId, cantidad }]
     * @returns {Object|null} La venta creada, o null si falla.
     */
    crear(items) {
      if (!items || items.length === 0) {
        console.warn('[DB] Venta sin items, no se registra.');
        return null;
      }

      /* Enriquecer items con snapshot del producto */
      const itemsEnriquecidos = items.map(item => {
        const prod = Productos.porId(item.productoId);
        if (!prod) {
          console.warn(`[DB] Producto ${item.productoId} no encontrado al vender.`);
          return null;
        }
        const cantidad  = parseFloat(item.cantidad) || 1;
        const subtotal  = prod.precio * cantidad;
        const utilidad  = (prod.precio - prod.costo) * cantidad;

        return {
          productoId: prod.id,
          nombre:     prod.nombre,
          emoji:      prod.emoji,
          precio:     prod.precio,
          costo:      prod.costo,
          unidad:     prod.unidad    || 'pza',
          fraccion:   prod.fraccion  || false,
          cantidad,
          subtotal,
          utilidad,
        };
      }).filter(Boolean); /* Elimina nulls */

      if (itemsEnriquecidos.length === 0) return null;

      const total      = itemsEnriquecidos.reduce((s, i) => s + i.subtotal,  0);
      const costoTotal = itemsEnriquecidos.reduce((s, i) => s + (i.costo * i.cantidad), 0);
      const utilidad   = total - costoTotal;
      const margen     = total > 0 ? (utilidad / total) * 100 : 0;

      const venta = {
        id:         _generarId(),
        fecha:      _ahora(),
        fechaDia:   _soloFecha(),
        items:      itemsEnriquecidos,
        total:      Math.round(total      * 100) / 100,
        costoTotal: Math.round(costoTotal * 100) / 100,
        utilidad:   Math.round(utilidad   * 100) / 100,
        margen:     Math.round(margen     * 100) / 100,
      };

      const lista = _leer(KEYS.VENTAS, []);
      lista.push(venta);
      _guardar(KEYS.VENTAS, lista);
      return venta;
    },

    /**
     * Elimina una venta por ID.
     * En producción considera solo marcar como cancelada.
     */
    eliminar(id) {
      const lista = _leer(KEYS.VENTAS, []).filter(v => v.id !== id);
      return _guardar(KEYS.VENTAS, lista);
    },
  };


  /* ─────────────────────────────────────────────────────────
     MÓDULO: GASTOS (MANDADO)
  ───────────────────────────────────────────────────────── */

  /**
   * Estructura de un gasto:
   * {
   *   id:           string   — ID único
   *   fecha:        string   — ISO fecha del gasto
   *   fechaDia:     string   — "YYYY-MM-DD"
   *   descripcion:  string   — Qué se compró
   *   monto:        number   — Monto total pagado
   *   cantidad:     number   — Piezas o kg comprados
   *   costoUnit:    number   — monto / cantidad
   *   productoId:   string   — ID del producto relacionado (opcional)
   *   productoNom:  string   — Nombre del producto (snapshot)
   * }
   */
  const Gastos = {

    /** Retorna todos los gastos, más recientes primero */
    todos() {
      return _leer(KEYS.GASTOS, [])
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    },

    /** Gastos del día ("YYYY-MM-DD") o de hoy */
    delDia(fecha) {
      const dia = fecha || _soloFecha();
      return _leer(KEYS.GASTOS, []).filter(g => g.fechaDia === dia);
    },

    /** Gastos de los últimos N días */
    ultimosDias(n) {
      const hasta = new Date();
      const desde = new Date();
      desde.setDate(desde.getDate() - (n - 1));
      desde.setHours(0, 0, 0, 0);
      return _leer(KEYS.GASTOS, []).filter(g => {
        const f = new Date(g.fecha);
        return f >= desde && f <= hasta;
      });
    },

    /**
     * Registra un nuevo gasto.
     * Si tiene productoId, actualiza el costo unitario del producto.
     */
    crear(datos) {
      if (!datos.descripcion || !datos.descripcion.trim()) {
        console.warn('[DB] Gasto sin descripción.');
        return null;
      }
      if (isNaN(parseFloat(datos.monto)) || parseFloat(datos.monto) <= 0) {
        console.warn('[DB] Monto inválido en gasto.');
        return null;
      }

      const monto    = parseFloat(datos.monto)    || 0;
      const cantidad = parseFloat(datos.cantidad) || 1;
      const costoUnit = cantidad > 0 ? monto / cantidad : monto;

      /* Snapshot del nombre del producto relacionado */
      let productoNom = '';
      if (datos.productoId) {
        const prod = Productos.porId(datos.productoId);
        productoNom = prod ? prod.nombre : '';

        /* Actualizar costo unitario del producto automáticamente */
        if (prod) {
          Productos.actualizar(datos.productoId, { costo: Math.round(costoUnit * 100) / 100 });
        }
      }

      const gasto = {
        id:          _generarId(),
        fecha:       datos.fecha ? new Date(datos.fecha).toISOString() : _ahora(),
        fechaDia:    datos.fecha ? (() => {
          /* Parsear como fecha LOCAL, no UTC */
          const partes = datos.fecha.split('-').map(Number);
          const d = new Date(partes[0], partes[1] - 1, partes[2]);
          const y  = d.getFullYear();
          const m  = String(d.getMonth() + 1).padStart(2, '0');
          const dd = String(d.getDate()).padStart(2, '0');
          return `${y}-${m}-${dd}`;
        })() : _soloFecha(),
        descripcion: datos.descripcion.trim(),
        monto:       Math.round(monto    * 100) / 100,
        cantidad:    Math.round(cantidad * 100) / 100,
        costoUnit:   Math.round(costoUnit * 100) / 100,
        productoId:  datos.productoId || '',
        productoNom,
      };

      const lista = _leer(KEYS.GASTOS, []);
      lista.push(gasto);
      _guardar(KEYS.GASTOS, lista);
      return gasto;
    },

    /** Elimina un gasto por ID */
    eliminar(id) {
      const lista = _leer(KEYS.GASTOS, []).filter(g => g.id !== id);
      return _guardar(KEYS.GASTOS, lista);
    },

    /** Suma total de gastos de una lista */
    sumarMonto(lista) {
      return lista.reduce((s, g) => s + g.monto, 0);
    },
  };


  /* ─────────────────────────────────────────────────────────
     MÓDULO: REPORTES (cálculos sobre los datos)
  ───────────────────────────────────────────────────────── */
  const Reportes = {

    /**
     * Calcula métricas para un período dado.
     *
     * FUENTES:
     *   totalVentas   → suma de ventas (precio × cantidad)
     *   costoVentas   → costo real de lo vendido (costo × cantidad, del snapshot)
     *   gastosMandado → lo que se pagó en el mandado (puede ser distinto)
     *   gananciaReal  → totalVentas - costoVentas  (lo que quedó en la caja)
     *
     * "Costos" en pantalla = costoVentas (lo que costó lo que se vendió).
     * "Mandado" es informativo por separado pero no resta de la ganancia
     * a menos que el dueño registre cada compra como gasto.
     */
    calcular(ventas, gastos) {
      const totalVentas    = ventas.reduce((s, v) => s + v.total,      0);
      const costoVentas    = ventas.reduce((s, v) => s + v.costoTotal, 0);
      const gananciaVentas = ventas.reduce((s, v) => s + v.utilidad,   0);
      const totalMandado   = gastos.reduce((s, g) => s + g.monto,      0);

      /* Margen SOLO sobre lo que se vendió — no mezclar con mandado */
      const margen = totalVentas > 0
        ? (gananciaVentas / totalVentas) * 100
        : 0;

      /* Balance de caja = ventas - mandado (puede ser negativo en días de surtido) */
      const balanceCaja = totalVentas - totalMandado;

      return {
        totalVentas:    Math.round(totalVentas    * 100) / 100,
        totalCostos:    Math.round(costoVentas    * 100) / 100,
        totalUtilidad:  Math.round(gananciaVentas * 100) / 100, /* ganancia REAL de ventas */
        margen:         Math.round(margen         * 100) / 100,
        totalMandado:   Math.round(totalMandado   * 100) / 100,
        balanceCaja:    Math.round(balanceCaja    * 100) / 100,
        costoVentas:    Math.round(costoVentas    * 100) / 100,
        numVentas:      ventas.length,
        ticketPromedio: ventas.length > 0
          ? Math.round((totalVentas / ventas.length) * 100) / 100
          : 0,
      };
    },

    /** Agrupa ventas por día para gráfica (últimos N días) */
    porDia(n = 7) {
      const dias = [];
      for (let i = n - 1; i >= 0; i--) {
        const fecha = new Date();
        fecha.setDate(fecha.getDate() - i);
        /* Usar _soloFecha directo con el objeto Date (sin pasar por ISO) */
        const key = _soloFecha();
        /* Restar los días correctamente usando fecha local */
        const d   = new Date();
        d.setDate(d.getDate() - i);
        const y   = d.getFullYear();
        const m   = String(d.getMonth() + 1).padStart(2, '0');
        const dd  = String(d.getDate()).padStart(2, '0');
        const keyLocal = `${y}-${m}-${dd}`;
        const ventasDia = Ventas.delDia(keyLocal);
        dias.push({
          fecha:    keyLocal,
          total:    ventasDia.reduce((s, v) => s + v.total,    0),
          utilidad: ventasDia.reduce((s, v) => s + v.utilidad, 0),
          count:    ventasDia.length,
        });
      }
      return dias;
    },

    /** Ranking de productos más vendidos */
    topProductos(ventas, limite = 5) {
      const mapa = {};
      ventas.forEach(v => {
        v.items.forEach(item => {
          if (!mapa[item.productoId]) {
            mapa[item.productoId] = {
              productoId: item.productoId,
              nombre:     item.nombre,
              emoji:      item.emoji,
              unidad:     item.unidad    || 'pza',
              fraccion:   item.fraccion  || false,
              cantidad:   0,
              total:      0,
              utilidad:   0,
            };
          }
          mapa[item.productoId].cantidad += item.cantidad;
          mapa[item.productoId].total    += item.subtotal;
          mapa[item.productoId].utilidad += item.utilidad;
        });
      });

      return Object.values(mapa)
        .sort((a, b) => b.total - a.total)
        .slice(0, limite);
    },

    /**
     * Genera un insight en lenguaje natural.
     * Compara hoy vs ayer y retorna una frase amigable.
     */
    generarInsight() {
      const hoy  = Ventas.delDia();

      /* Calcular fecha de ayer en hora LOCAL */
      const anotacion = new Date();
      anotacion.setDate(anotacion.getDate() - 1);
      const ay = anotacion.getFullYear();
      const am = String(anotacion.getMonth() + 1).padStart(2, '0');
      const ad = String(anotacion.getDate()).padStart(2, '0');
      const ayer = Ventas.delDia(`${ay}-${am}-${ad}`);

      const totalHoy  = hoy.reduce( (s, v) => s + v.total, 0);
      const totalAyer = ayer.reduce((s, v) => s + v.total, 0);
      const ganHoy    = hoy.reduce( (s, v) => s + v.utilidad, 0);

      if (hoy.length === 0) {
        return '¡Registra tu primera venta del día! 🚀';
      }

      const fmt = Config.formatearPrecio;

      if (totalAyer === 0) {
        return `Hoy llevas ${fmt(totalHoy)} en ventas y ${fmt(ganHoy)} de ganancia. ¡Buen ritmo!`;
      }

      const diff   = totalHoy - totalAyer;
      const pct    = Math.abs(Math.round((diff / totalAyer) * 100));
      const signo  = diff >= 0 ? '+' : '-';
      const emoji  = diff >= 0 ? '📈' : '📉';

      if (diff >= 0) {
        return `${emoji} Hoy vas ${pct}% mejor que ayer (${signo}${fmt(Math.abs(diff))}). ¡Sigue así!`;
      } else {
        return `${emoji} Hoy vas ${pct}% menos que ayer. Pero llevas ${fmt(totalHoy)} — ¡aún hay tiempo!`;
      }
    },
  };


  /* ─────────────────────────────────────────────────────────
     MÓDULO: BACKUP / RESTORE
  ───────────────────────────────────────────────────────── */
  const Backup = {

    /**
     * Exporta todos los datos como JSON descargable.
     * El usuario puede guardar este archivo como respaldo.
     */
    exportar() {
      const datos = {
        version:   VERSION,
        exportadoEn: _ahora(),
        config:    Config.obtener(),
        productos: Productos.todos(),
        ventas:    _leer(KEYS.VENTAS, []),
        gastos:    _leer(KEYS.GASTOS, []),
      };

      const json = JSON.stringify(datos, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `ventafacil_backup_${_soloFecha()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    },

    /**
     * Importa datos desde un archivo JSON de respaldo.
     * @param {File} archivo — File object del input[type=file]
     * @returns {Promise<boolean>}
     */
    importar(archivo) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            const datos = JSON.parse(e.target.result);
            /* Validación mínima */
            if (!datos.productos || !datos.ventas || !datos.gastos) {
              reject(new Error('Archivo inválido o incompleto.'));
              return;
            }
            _guardar(KEYS.CONFIG,    datos.config    || {});
            _guardar(KEYS.PRODUCTOS, datos.productos || []);
            _guardar(KEYS.VENTAS,    datos.ventas    || []);
            _guardar(KEYS.GASTOS,    datos.gastos    || []);
            resolve(true);
          } catch (err) {
            reject(new Error('No se pudo leer el archivo.'));
          }
        };
        reader.onerror = () => reject(new Error('Error al leer el archivo.'));
        reader.readAsText(archivo);
      });
    },
  };


  /* ─────────────────────────────────────────────────────────
     MÓDULO: RESET (zona de peligro)
  ───────────────────────────────────────────────────────── */
  const Reset = {

    /** Borra TODOS los datos y reinicia la app */
    todo() {
      Object.values(KEYS).forEach(key => localStorage.removeItem(key));
      init();
      console.warn('[DB] Reset total ejecutado.');
    },

    /** Solo borra ventas y gastos (mantiene productos y config) */
    soloTransacciones() {
      _guardar(KEYS.VENTAS,  []);
      _guardar(KEYS.GASTOS, []);
      console.warn('[DB] Ventas y gastos eliminados.');
    },
  };


  /* ─────────────────────────────────────────────────────────
     API PÚBLICA
  ───────────────────────────────────────────────────────── */
  return {
    init,
    Config,
    Productos,
    Ventas,
    Gastos,
    Reportes,
    Backup,
    Reset,
    /* Utilidades públicas útiles para otros módulos */
    utils: {
      soloFecha: _soloFecha,
      ahora:     _ahora,
      generarId: _generarId,
    },
  };

})();

/* Hacer disponible globalmente */
window.DB = DB;
