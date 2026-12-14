import { useState } from "react";
import { obtenerLlenados, crearLlenado, actualizarLlenado, eliminarLlenado } from "@/features/refills/services/llenadoService";
import useListaCrud from "@/shared/hooks/useListaCrud";
import FiltroTiempo from "@/shared/components/FiltroTiempo";
import Modal from "@/shared/components/Modal";
import ConfirmModal from "@/shared/components/ConfirmModal";
import SkeletonLoader from "@/shared/components/SkeletonLoader";
import toast from "react-hot-toast";
import { formatPeso, groupByDay, formatFechaDia, filtrarPorTiempo, FILTRO_CONFIG, hoyLocal, isoToInputDate, prepararFechaBackend } from "@/shared/utils/format";
import { inputCls, btnPrimary, btnSecondary } from "@/shared/styles/cls";
import { useConfig } from "@/core/config/ConfigContext";
import { normalizarTextoProducto } from "@/shared/utils/productos";

// Conversores form ↔ modelo
const llenadoToForm = (l, catProductos) => {
    const cantidades = {};
    catProductos.forEach(p => { cantidades[p.key] = 0; });
    l.productos.forEach(({ producto, cantidad }) => { 
        const match = catProductos.find(c => c.label === producto || c.key === producto);
        if (match) cantidades[match.key] = cantidad;
        else cantidades[producto] = cantidad;
    });
    return { cantidades, costo_total: l.costo_total ?? "", fecha: isoToInputDate(l.fecha) };
};

const formToPayload = ({ cantidades, costo_total, fecha }, catProductos) => ({
    productos: catProductos
        .filter(({ key }) => Number(cantidades[key]) > 0)
        .map(({ key, label }) => ({ producto: label || key, cantidad: Number(cantidades[key]) })),
    ...(costo_total !== "" && { costo_total: Number(costo_total) }),
    ...(fecha && { fecha: prepararFechaBackend(fecha) }),
});

// ── Formulario ────────────────────────────────────────────────────────────

// Stepper táctil: fila con label a la izq y controles a la der
const Stepper = ({ label, value, onChange }) => (
    <div className="flex items-center justify-between bg-slate-50 rounded-2xl px-4 py-3 sm:flex-col sm:items-center sm:py-4">
        <span className="text-sm font-bold text-slate-700 sm:text-xs sm:uppercase sm:tracking-wider sm:mb-2">{label}</span>
        <div className="flex items-center gap-1">
            <button
                type="button"
                onClick={() => onChange(Math.max(0, Number(value) - 1))}
                className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-200 hover:bg-slate-300 active:bg-slate-400 text-slate-700 text-2xl font-bold transition-colors touch-manipulation select-none"
            >−</button>
            <input
                type="number"
                inputMode="numeric"
                min="0"
                value={value === 0 ? "" : value}
                onChange={(e) => onChange(e.target.value)}
                onBlur={(e) => {
                    const v = parseInt(e.target.value, 10);
                    onChange(isNaN(v) ? 0 : Math.max(0, v));
                }}
                placeholder="0"
                className="w-12 text-center text-2xl font-extrabold text-slate-900 tabular-nums bg-transparent border-0 focus:outline-none focus:ring-2 focus:ring-blue-400 rounded-lg px-0"
            />
            <button
                type="button"
                onClick={() => onChange(Number(value) + 1)}
                className="w-11 h-11 flex items-center justify-center rounded-xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white text-2xl font-bold transition-colors touch-manipulation select-none"
            >+</button>
        </div>
    </div>
);

const FormLlenado = ({ envaseConfig = [], inicial, onGuardar, onCancelar, esEdicion = false }) => {
    const defaultCantidades = {};
    envaseConfig.forEach(p => { defaultCantidades[p.key] = 0; });

    const [form, setForm]         = useState(inicial || { cantidades: defaultCantidades, costo_total: "", fecha: hoyLocal() });
    const [enviando, setEnviando] = useState(false);
    const [error, setError]       = useState(null);

    const setCantidad = (key, val) =>
        setForm((p) => ({ ...p, cantidades: { ...p.cantidades, [key]: val } }));

    const handleSubmit = async (e) => {
        e.preventDefault(); setError(null);
        const payload = formToPayload(form, envaseConfig);
        if (!payload.productos.length) return setError("Ingresa al menos un producto.");
        setEnviando(true);
        try { 
            await onGuardar(payload); 
            if (!esEdicion) setForm({ cantidades: defaultCantidades, costo_total: "", fecha: hoyLocal() }); 
        }
        catch (err) { setError(err.response?.data?.message || "Error al guardar."); }
        finally { setEnviando(false); }
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Fecha del registro</label>
                <input type="date" value={form.fecha} max={hoyLocal()}
                    onChange={(e) => setForm((p) => ({ ...p, fecha: e.target.value }))}
                    className={`${inputCls} sm:w-48`} />
            </div>
            <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Unidades a cargar</p>
                {/* Mobile: 1 columna full con steppers en fila. sm+: 3 columnas */}
                <div className="flex flex-col gap-2 sm:grid sm:grid-cols-3 sm:gap-3">
                    {envaseConfig.map(({ key, label }) => (
                        <Stepper key={key} label={label}
                            value={form.cantidades[key] || 0}
                            onChange={(v) => setCantidad(key, v)} />
                    ))}
                </div>
            </div>

            <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Costo total</label>
                <input type="number" inputMode="numeric" min="0" value={form.costo_total}
                    onChange={(e) => setForm((p) => ({ ...p, costo_total: e.target.value }))}
                    placeholder="Ej: 45000" className={`${inputCls} sm:w-48`}
                    required/>
            </div>
            {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{error}</p>}
            <div className="flex gap-2">
                <button type="submit" disabled={enviando} className={btnPrimary}>
                    {enviando ? "Guardando..." : esEdicion ? "Actualizar" : "Registrar carga"}
                </button>
                {esEdicion && <button type="button" onClick={onCancelar} className={btnSecondary}>Cancelar</button>}
            </div>
        </form>
    );
};


// ── Accordion de días ─────────────────────────────────────────────────────
const LlenadoFila = ({ llenado, onEditar, onEliminar }) => (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mb-3 last:mb-0 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2 items-center">
            {llenado.productos.map((p, i) => (
                <span key={i} className="text-xs font-bold bg-blue-50 text-blue-800 border border-blue-100 px-3 py-1.5 rounded-lg shadow-sm">
                    {p.cantidad} <span className="font-medium text-slate-500">{p.producto}</span>
                </span>
            ))}
        </div>
        {llenado.costo_total != null && (
            <div className="flex justify-between items-center text-sm border-t border-slate-50 pt-2 mt-1">
                <span className="text-slate-500 font-semibold text-xs tracking-wider uppercase">Costo Logistica</span>
                <span className="text-slate-800 font-extrabold">{formatPeso(llenado.costo_total)}</span>
            </div>
        )}
        <div className="flex gap-2 pt-3 border-t border-slate-100 mt-1">
            <button onClick={() => onEditar(llenado)} className="text-xs font-bold text-blue-600 hover:text-blue-800 px-3 py-1.5 bg-blue-50 rounded-lg transition-colors">Editar</button>
            <button onClick={() => onEliminar(llenado._id)} className="text-xs font-bold text-red-600 hover:text-red-800 px-3 py-1.5 bg-red-50 rounded-lg transition-colors">Eliminar</button>
        </div>
    </div>
);

const AccordionDia = ({ diaKey, items, expanded, onToggle, onEditar, onEliminar }) => {
    const totales = items.reduce((acc, l) => {
        l.productos.forEach(({ producto, cantidad }) => { acc[producto] = (acc[producto] || 0) + cantidad; });
        return acc;
    }, {});

    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <button onClick={() => onToggle(diaKey)}
                className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition text-left">
                <div>
                    <p className="text-sm font-bold text-slate-800 capitalize">{formatFechaDia(diaKey + "T12:00:00")}</p>
                    <p className="text-xs text-slate-400">{items.length} {items.length === 1 ? "carga" : "cargas"}</p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex gap-1.5">
                        {Object.entries(totales).map(([p, c]) => (
                            <span key={p} className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{c} {p}</span>
                        ))}
                    </div>
                    <span className="text-slate-400 text-sm">{expanded ? "▲" : "▼"}</span>
                </div>
            </button>
            {expanded && (
                <div className="px-4 pb-4 border-t border-slate-100 bg-slate-50/50 pt-3">
                    {items.map((l) => <LlenadoFila key={l._id} llenado={l} onEditar={onEditar} onEliminar={onEliminar} />)}
                </div>
            )}
        </div>
    );
};

// ── Página principal ──────────────────────────────────────────────────────
const LlenadosPage = () => {
    const { config } = useConfig();
    const productosBase = config?.productos || [];

    const { items: llenados, cargando, error, agregar, actualizar, eliminar: eliminarLocal } =
        useListaCrud(() => obtenerLlenados().then((r) => r.data));

    const [filtroTiempo, setFiltroTiempo] = useState("hoy");
    const [expanded,     setExpanded]     = useState(new Set());
    const [editando,     setEditando]     = useState(null);
    const [confirmar,    setConfirmar]    = useState(null); // { id }

    const handleFiltro = (val) => { setFiltroTiempo(val); setExpanded(new Set()); };
    const toggleDia = (key) => setExpanded((p) => {
        const n = new Set(p); n.has(key) ? n.delete(key) : n.add(key); return n;
    });

    const handleCrear  = async (payload) => { const { data } = await crearLlenado(payload); agregar(data); };
    const handleEditar = async (payload) => {
        const { data } = await actualizarLlenado(editando._id, payload);
        actualizar(data); setEditando(null);
    };
    const handleEliminar = async () => {
        const { id } = confirmar;
        await eliminarLlenado(id);
        eliminarLocal(id);
        toast.success("Llenado eliminado correctamente.");
    };

    const filtrados  = filtrarPorTiempo(llenados, filtroTiempo);
    const porDia     = groupByDay(filtrados);
    const dias       = Object.keys(porDia).sort().reverse();
    const labelCorto = FILTRO_CONFIG.find((f) => f.value === filtroTiempo)?.labelCorto || "";
    const acumulado  = filtrados.reduce((acc, l) => {
        l.productos.forEach(({ producto, cantidad }) => {
            const norm = normalizarTextoProducto(producto);
            acc[norm] = (acc[norm] || 0) + cantidad;
        });
        return acc;
    }, {});

    return (
        <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
            <div className="max-w-3xl mx-auto mb-6">
                <h1 className="text-2xl font-extrabold text-slate-800">Llenados</h1>
                <p className="text-sm text-slate-500 mt-1">Registro de cargas de la camioneta.</p>
            </div>

            <div className="max-w-3xl mx-auto grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
                {productosBase.map(({ key, label }) => {
                    const cantidadAcumulada = acumulado[normalizarTextoProducto(label)] ?? acumulado[normalizarTextoProducto(key)] ?? 0;
                    return (
                        <div key={key} className="bg-white border border-slate-200 rounded-2xl shadow-sm px-4 py-4 text-center">
                            <p className="text-2xl font-extrabold text-slate-800">{cantidadAcumulada}</p>
                            <p className="text-xs text-slate-400 uppercase tracking-wider mt-1 capitalize">{labelCorto}</p>
                            <p className="text-xs text-slate-600 mt-0.5 font-medium">{label}</p>
                        </div>
                    );
                })}
            </div>

            <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
                <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider mb-4">Registrar carga</h2>
                <FormLlenado envaseConfig={productosBase} onGuardar={handleCrear} />
            </div>

            <div className="max-w-3xl mx-auto flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-700">
                    Historial <span className="ml-2 text-sm font-normal text-slate-400">({filtrados.length} registros)</span>
                </h2>
                <FiltroTiempo valor={filtroTiempo} onChange={handleFiltro} />
            </div>

            <div className="max-w-3xl mx-auto flex flex-col gap-3">
                {cargando && <SkeletonLoader lines={2} />}
                {error && !cargando && <div className="bg-red-50 border border-red-200 text-red-600 rounded-xl px-5 py-4 text-sm font-semibold">{error}</div>}
                {!cargando && !error && dias.length === 0 && <p className="text-center py-16 text-slate-400">Sin registros para este periodo.</p>}
                {!cargando && !error && dias.map((dk) => (
                    <AccordionDia key={dk} diaKey={dk} items={porDia[dk]}
                        expanded={expanded.has(dk)} onToggle={toggleDia}
                        onEditar={setEditando}
                        onEliminar={(id) => setConfirmar({ id })} />
                ))}
            </div>

            <Modal isOpen={!!editando} onClose={() => setEditando(null)} title="Editar llenado">
                {editando && (
                    <FormLlenado envaseConfig={productosBase} inicial={llenadoToForm(editando, productosBase)}
                        onGuardar={handleEditar} onCancelar={() => setEditando(null)} esEdicion />
                )}
            </Modal>

            <ConfirmModal
                isOpen={!!confirmar}
                onClose={() => setConfirmar(null)}
                onConfirm={handleEliminar}
                title="Eliminar llenado"
                message="¿Eliminar este llenado? Esta acción no se puede deshacer."
                confirmLabel="Eliminar"
            />
        </div>
    );
};

export default LlenadosPage;
