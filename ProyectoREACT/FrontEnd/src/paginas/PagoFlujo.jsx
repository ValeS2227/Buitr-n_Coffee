import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { API_URL } from "../config.js";
import { useCarrito } from "../context/CarritoContext";
import HeaderGlobal from "../components/HeaderGlobal";
import "../estilos/pago.css";

const PEDIDO_KEY = "buitron-pse-pedido";
const TOTAL_KEY = "buitron-pse-total";
const obtenerToken = () => localStorage.getItem("token");
const headersAuth = (token) => ({ Authorization: `Bearer ${token}` });

function obtenerUsuarioGuardado() {
  try {
    return JSON.parse(localStorage.getItem("usuario") || "null");
  } catch {
    return null;
  }
}

function crearDatosEntrega(usuario) {
  return {
    correo: usuario?.Correo || usuario?.correo || "",
    nombre: `${usuario?.Nombre_usuario || usuario?.nombre_usuario || usuario?.nombre || ""} ${usuario?.Apellido || usuario?.apellido || ""}`.trim(),
    telefono: String(usuario?.Telefono || usuario?.telefono || ""),
    direccion: usuario?.Direccion || usuario?.direccion || "",
    ciudad: usuario?.Ciudad || usuario?.ciudad || usuario?.Municipio || usuario?.municipio || "",
  };
}

export default function PagoFlujo() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const refPayco = params.get("ref_payco");
  const { carrito, cargando, obtenerCarrito } = useCarrito();
  const token = obtenerToken();
  const usuario = obtenerUsuarioGuardado();
  const subtotal = Number(carrito.total) || 0;
  const envio = subtotal >= 50000 ? 0 : 5000;
  const totalCarrito = useMemo(() => subtotal + envio, [subtotal, envio]);

  const [paso, setPaso] = useState(() => refPayco ? 3 : sessionStorage.getItem(PEDIDO_KEY) ? 2 : 1);
  const [datosEntrega, setDatosEntrega] = useState(() => crearDatosEntrega(usuario));
  const [bancos, setBancos] = useState([]);
  const [pago, setPago] = useState({ banco: "", tipoPersona: "0", tipoDoc: "CC", numDoc: String(usuario?.Documento || usuario?.documento || "").replace(/\D/g, "") });
  const [pedidoId, setPedidoId] = useState(() => sessionStorage.getItem(PEDIDO_KEY) || "");
  const [totalPedido, setTotalPedido] = useState(() => Number(sessionStorage.getItem(TOTAL_KEY)) || 0);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [cargandoBancos, setCargandoBancos] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const total = pedidoId && totalPedido ? totalPedido : totalCarrito;

  useEffect(() => {
    if (!token) navigate("/login", { replace: true });
  }, [token, navigate]);

  useEffect(() => {
    if (!cargando && !pedidoId && !refPayco && carrito.items.length === 0) {
      navigate("/carrito", { replace: true });
    }
  }, [cargando, pedidoId, refPayco, carrito.items.length, navigate]);

  useEffect(() => {
    if (!token || paso !== 2) return;
    setCargandoBancos(true);
    setError("");
    axios.get(`${API_URL}/api/pagos/bancos`, { headers: headersAuth(token) })
      .then(({ data }) => {
        if (!Array.isArray(data) || data.length === 0) throw new Error("ePayco no devolvió bancos disponibles.");
        setBancos(data);
      })
      .catch((err) => {
        setBancos([]);
        setError(err.response?.data?.message || err.message || "No se pudieron cargar los bancos de ePayco.");
      })
      .finally(() => setCargandoBancos(false));
  }, [token, paso]);

  useEffect(() => {
    if (!token || !refPayco) return;
    setPaso(3);
    axios.get(`${API_URL}/api/pagos/estado`, {
      params: { ref_payco: refPayco },
      headers: headersAuth(token),
    })
      .then(({ data }) => {
        setResultado(data);
        if (data.estado === "Aceptada") {
          sessionStorage.removeItem(PEDIDO_KEY);
          sessionStorage.removeItem(TOTAL_KEY);
        }
      })
      .catch((err) => setResultado({ estado: "Error", message: err.response?.data?.message || "No se pudo confirmar el pago con ePayco." }));
  }, [token, refPayco]);

  const cambiarEntrega = (campo) => (event) => {
    setDatosEntrega((actual) => ({ ...actual, [campo]: event.target.value }));
  };
  const cambiarPago = (campo) => (event) => {
    setPago((actual) => ({ ...actual, [campo]: event.target.value }));
  };

  const continuarAlPago = async (event) => {
    event.preventDefault();
    const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datosEntrega.correo.trim());
    if (!correoValido || !datosEntrega.nombre.trim() || datosEntrega.telefono.replace(/\D/g, "").length < 7 || !datosEntrega.direccion.trim() || !datosEntrega.ciudad.trim()) {
      setError("Completa los datos de entrega y revisa que el correo y el teléfono sean válidos.");
      return;
    }

    setProcesando(true);
    setError("");
    try {
      let idPedido = pedidoId;
      let montoPedido = totalPedido;
      if (!idPedido) {
        const direccion = `${datosEntrega.direccion.trim()}, ${datosEntrega.ciudad.trim()}`;
        const { data } = await axios.post(`${API_URL}/api/pedidos`, {
          direccion,
          metodoPago: "ePayco PSE",
        }, { headers: headersAuth(token) });
        idPedido = String(data.ID_Pedido);
        montoPedido = Number(data.pedido?.total ?? totalCarrito);
        setPedidoId(idPedido);
        setTotalPedido(montoPedido);
        sessionStorage.setItem(PEDIDO_KEY, idPedido);
        sessionStorage.setItem(TOTAL_KEY, String(montoPedido));
        await obtenerCarrito();
      }
      setPaso(2);
    } catch (err) {
      setError(err.response?.data?.message || "No se pudo reservar tu pedido. Inténtalo de nuevo.");
    } finally {
      setProcesando(false);
    }
  };

  const continuarAlBanco = async (event) => {
    event.preventDefault();
    if (!pago.banco || pago.numDoc.replace(/\D/g, "").length < 5) {
      setError("Selecciona un banco e ingresa un número de documento válido.");
      return;
    }
    setProcesando(true);
    setError("");
    try {
      const { data } = await axios.post(`${API_URL}/api/pagos/pse`, {
        pedidoId,
        bank: pago.banco,
        tipoPersona: pago.tipoPersona,
        docType: pago.tipoDoc,
        docNumber: pago.numDoc,
        city: datosEntrega.ciudad,
      }, { headers: headersAuth(token) });
      if (!data.urlBanco) throw new Error("ePayco no entregó el enlace seguro del banco.");
      window.location.assign(data.urlBanco);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "No se pudo iniciar el pago con ePayco.");
      setProcesando(false);
    }
  };

  const reintentar = () => {
    setResultado(null);
    setError("");
    navigate("/pago", { replace: true });
    setPaso(2);
  };

  if (cargando && !pedidoId && !refPayco) return <div className="cargando">Cargando pago...</div>;

  return (
    <>
      <HeaderGlobal />
      <main className="pago-pagina">
        <div className="pago-container">
          <section className="pago-card">
            <div className="pago-titulo">
              {paso < 3 && <button className="pago-atras" type="button" onClick={() => paso === 2 ? setPaso(1) : navigate("/carrito")} aria-label={paso === 2 ? "Volver a entrega" : "Volver al carrito"}>←</button>}
              <div>
                <p className="pago-etiqueta">BUITRÓN COFFEE · PAGO EN LÍNEA</p>
                <h1>{paso === 1 ? "Datos de entrega" : paso === 2 ? "Pago seguro con ePayco" : "Estado del pago"}</h1>
              </div>
            </div>

            {paso === 1 && (
              <form className="pago-formulario" onSubmit={continuarAlPago}>
                <label>Correo electrónico<input type="email" autoComplete="email" value={datosEntrega.correo} onChange={cambiarEntrega("correo")} required /></label>
                <label>Nombre completo<input autoComplete="name" value={datosEntrega.nombre} onChange={cambiarEntrega("nombre")} required /></label>
                <label>Teléfono<input type="tel" inputMode="tel" autoComplete="tel" value={datosEntrega.telefono} onChange={(event) => setDatosEntrega((actual) => ({ ...actual, telefono: event.target.value.replace(/[^\d+\s()-]/g, "").slice(0, 20) }))} required /></label>
                <label>Dirección de entrega<textarea rows={2} autoComplete="street-address" value={datosEntrega.direccion} onChange={cambiarEntrega("direccion")} required /></label>
                <label>Ciudad o municipio<input autoComplete="address-level2" value={datosEntrega.ciudad} onChange={cambiarEntrega("ciudad")} required /></label>
                <div className="pago-total"><span>Total aproximado</span><strong>${totalCarrito.toLocaleString("es-CO")} COP</strong></div>
                {error && <p className="pago-error" role="alert">{error}</p>}
                <button className="pago-boton" type="submit" disabled={procesando}>{procesando ? "Reservando pedido..." : "Continuar"}</button>
              </form>
            )}

            {paso === 2 && (
              <form className="pago-formulario" onSubmit={continuarAlBanco}>
                <p className="pago-descripcion">Elige una opción bancaria disponible en ePayco. Los datos de pago se procesan en la plataforma segura de ePayco.</p>
                <label>Banco o billetera
                  <select value={pago.banco} onChange={cambiarPago("banco")} disabled={cargandoBancos} required>
                    <option value="">{cargandoBancos ? "Cargando bancos..." : "Selecciona una opción"}</option>
                    {bancos.map((banco) => <option key={banco.codigo} value={banco.codigo}>{banco.nombre}</option>)}
                  </select>
                </label>
                <fieldset className="pago-tipo-persona">
                  <legend>Tipo de persona</legend>
                  <label><input type="radio" name="tipoPersona" value="0" checked={pago.tipoPersona === "0"} onChange={cambiarPago("tipoPersona")} /> Natural</label>
                  <label><input type="radio" name="tipoPersona" value="1" checked={pago.tipoPersona === "1"} onChange={cambiarPago("tipoPersona")} /> Jurídica</label>
                </fieldset>
                <div className="pago-documento">
                  <label>Tipo de documento
                    <select value={pago.tipoDoc} onChange={cambiarPago("tipoDoc")}>
                      <option value="CC">Cédula</option><option value="CE">Cédula de extranjería</option><option value="NIT">NIT</option><option value="PP">Pasaporte</option>
                    </select>
                  </label>
                  <label>Número de documento
                    <input inputMode="numeric" value={pago.numDoc} onChange={(event) => setPago((actual) => ({ ...actual, numDoc: event.target.value.replace(/\D/g, "").slice(0, 20) }))} required />
                  </label>
                </div>
                <div className="pago-total"><span>Total a pagar</span><strong>${total.toLocaleString("es-CO")} COP</strong></div>
                {pedidoId && <p className="pago-aviso">Pedido #{pedidoId} reservado. Puedes reintentar el inicio si ePayco no respondió.</p>}
                {error && <p className="pago-error" role="alert">{error}</p>}
                <button className="pago-boton" type="submit" disabled={procesando || cargandoBancos || bancos.length === 0 || !pago.banco}>
                  {procesando ? "Conectando con ePayco..." : "Continuar al banco"}
                </button>
                <p className="pago-seguridad">No ingreses datos de tarjeta en esta página. La validación se realiza en ePayco.</p>
              </form>
            )}

            {paso === 3 && (
              <section className="pago-resultado" aria-live="polite">
                {!resultado && <p>Verificando el pago con ePayco...</p>}
                {resultado?.estado === "Aceptada" && <><span className="pago-icono">✓</span><h2>Pago aprobado</h2><p>Tu pedido #{resultado.pedidoId || pedidoId} quedó pagado. Gracias por tu compra.</p></>}
                {resultado?.estado === "Pendiente" && <><span className="pago-icono pendiente">…</span><h2>Pago pendiente</h2><p>El banco aún no confirma la transacción. Puedes consultar el estado más tarde.</p></>}
                {resultado && !["Aceptada", "Pendiente"].includes(resultado.estado) && <><span className="pago-icono error">!</span><h2>No se confirmó el pago</h2><p>{resultado.message || "La transacción no se pudo verificar."}</p><button className="pago-boton" type="button" onClick={reintentar}>Intentar nuevamente</button></>}
                <button className="pago-boton" type="button" onClick={() => navigate("/catalogo")}>Volver al catálogo</button>
              </section>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
