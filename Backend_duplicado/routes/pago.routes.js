const express = require("express");
const router = express.Router();
const supabase = require("../config/supabaseClient");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const net = require("net");
const axios = require("axios");

const SECRET = process.env.JWT_SECRET || "secreto123";

const verificarToken = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) {
    return res.status(401).json({ message: "Token requerido" });
  }
  jwt.verify(token, SECRET, (err, decoded) => {
    if (err) {
      return res.status(401).json({ message: "Token inválido" });
    }
    req.usuarioId = decoded.id;
    next();
  });
};


function crearClienteEpayco() {
  const apiKey = process.env.EPAYCO_PUBLIC_KEY;
  const privateKey = process.env.EPAYCO_PRIVATE_KEY;
  if (!apiKey || !privateKey) return null;
  const crearEpayco = require("epayco-sdk-node");
  return crearEpayco({
    apiKey,
    privateKey,
    lang: "ES",
    test: true,
  });
}

function obtenerListaBancos(respuesta) {
  const candidatos = [respuesta?.data?.data, respuesta?.data, respuesta?.banks, respuesta];
  const bancos = candidatos.find(Array.isArray) || [];
  return bancos.map((banco) => ({
    codigo: String(banco.bankCode ?? banco.bank_code ?? banco.codigo ?? banco.code ?? banco.id ?? "").trim(),
    nombre: String(banco.bankName ?? banco.bank_name ?? banco.nombre ?? banco.name ?? banco.description ?? "").trim(),
  })).filter((banco) =>
    banco.codigo && !/^0+$/.test(banco.codigo) && banco.nombre && !/seleccione.*banco/i.test(banco.nombre)
  );
}

function encontrarCampo(objeto, nombres) {
  if (!objeto || typeof objeto !== "object") return null;
  for (const nombre of nombres) if (objeto[nombre]) return objeto[nombre];
  if (objeto.data && typeof objeto.data === "object") return encontrarCampo(objeto.data, nombres);
  return null;
}

function montoCoincide(recibido, esperado) {
  const a = Number(recibido);
  const b = Number(esperado);
  return Number.isFinite(a) && Number.isFinite(b) && a.toFixed(2) === b.toFixed(2);
}

function validarFirmaEpayco(datos) {
  const comercio = process.env.EPAYCO_P_CUST_ID_CLIENTE;
  const llave = process.env.EPAYCO_P_KEY;
  const { x_ref_payco, x_transaction_id, x_amount, x_currency_code, x_signature } = datos;
  if (!comercio || !llave || !x_ref_payco || !x_transaction_id || !x_amount || !x_currency_code || !x_signature) return false;
  const firmaEsperada = crypto.createHash("sha256")
    .update(`${comercio}^${llave}^${x_ref_payco}^${x_transaction_id}^${x_amount}^${x_currency_code}`)
    .digest("hex");
  const firmaA = Buffer.from(String(firmaEsperada).toLowerCase());
  const firmaB = Buffer.from(String(x_signature).toLowerCase());
  return firmaA.length === firmaB.length && crypto.timingSafeEqual(firmaA, firmaB);
}

function datosEpayco(req) {
  return { ...(req.query || {}), ...(req.body || {}) };
}

router.get("/bancos", verificarToken, async (req, res) => {
  try {
    if (String(process.env.EPAYCO_TEST || "true").toLowerCase() !== "true") {
      return res.status(503).json({ message: "Esta integración está limitada al ambiente de pruebas de ePayco" });
    }
    const epayco = crearClienteEpayco();
    if (!epayco) return res.status(503).json({ message: "Configura las credenciales de prueba de ePayco en el backend" });
    const respuesta = await epayco.bank.getBanks();
    if (respuesta?.error || respuesta?.success === false) {
      return res.status(502).json({ message: "No fue posible consultar los bancos disponibles" });
    }
    return res.json(obtenerListaBancos(respuesta));
  } catch (error) {
    console.error("Error consultando bancos ePayco:", error.message);
    return res.status(502).json({ message: "No fue posible consultar los bancos disponibles" });
  }
});

router.post("/pse", verificarToken, async (req, res) => {
  try {
    const { pedidoId, bank, tipoPersona = "0", docType = "CC", docNumber, city = "" } = req.body || {};
    if (!pedidoId || !bank || !docNumber || !city.trim()) {
      return res.status(400).json({ message: "Completa banco, documento y ciudad" });
    }

    if (String(process.env.EPAYCO_TEST || "true").toLowerCase() !== "true") {
      return res.status(503).json({ message: "Esta integración está limitada al ambiente de pruebas de ePayco" });
    }
    const epayco = crearClienteEpayco();
    if (!epayco) return res.status(503).json({ message: "Configura las credenciales de prueba de ePayco en el backend" });
    if (!process.env.EPAYCO_P_CUST_ID_CLIENTE || !process.env.EPAYCO_P_KEY) {
      return res.status(503).json({ message: "Configura la firma de confirmación de ePayco en el backend" });
    }

    const { data: pedido, error: errorPedido } = await supabase
      .from("pedido")
      .select("id, id_usuario, total, pagado, estado, referencia_pago")
      .eq("id", pedidoId)
      .eq("id_usuario", req.usuarioId)
      .maybeSingle();
    if (errorPedido) return res.status(500).json({ message: "No se pudo consultar el pedido" });
    if (!pedido) return res.status(404).json({ message: "Pedido no encontrado" });
    if (pedido.estado === "Cancelado") return res.status(409).json({ message: "Este pedido fue cancelado" });
    if (pedido.pagado) return res.status(409).json({ message: "Este pedido ya está pagado" });
    if (pedido.referencia_pago) {
      try {
        const anterior = await axios.get(`https://secure.epayco.io/validation/v1/reference/${encodeURIComponent(pedido.referencia_pago)}`, { timeout: 10000 });
        const codigoAnterior = String(anterior.data?.data?.x_cod_response || "");
        if (codigoAnterior === "1") {
          await supabase.from("pedido").update({ pagado: true }).eq("id", pedido.id).eq("id_usuario", req.usuarioId);
          return res.status(409).json({ message: "Este pedido ya fue pagado" });
        }
        if (codigoAnterior === "3" || !["2", "4"].includes(codigoAnterior)) {
          return res.status(409).json({ message: "El pago anterior sigue pendiente o no se pudo verificar" });
        }
      } catch {
        return res.status(409).json({ message: "No se pudo verificar el pago anterior; consulta su estado antes de reintentar" });
      }
    }

    const { data: usuario, error: errorUsuario } = await supabase
      .from("usuario")
      .select("nombre_usuario, apellido, correo, documento, telefono")
      .eq("id", req.usuarioId)
      .maybeSingle();
    if (errorUsuario || !usuario) return res.status(400).json({ message: "No se encontraron los datos del comprador" });

    const { data: pedidoEntrega, error: errorEntrega } = await supabase
      .from("pedido")
      .select("direccion")
      .eq("id", pedidoId)
      .single();
    if (errorEntrega) return res.status(500).json({ message: "No se pudo consultar la dirección del pedido" });

    const bancoRespuesta = await epayco.bank.getBanks();
    const bancos = obtenerListaBancos(bancoRespuesta);
    if (!bancos.some((item) => item.codigo === String(bank))) {
      return res.status(400).json({ message: "Selecciona un banco disponible en ePayco" });
    }

    const nombre = String(usuario.nombre_usuario || "").trim();
    const apellido = String(usuario.apellido || "").trim();
    const partesNombre = nombre.split(/\s+/);
    const primerNombre = partesNombre.shift() || "Comprador";
    const nombreCompleto = [partesNombre.join(" "), apellido].filter(Boolean).join(" ") || "Cliente";
    const frontend = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
    const backendPublico = (process.env.BACKEND_PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, "");
    const ipRecibida = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim().replace(/^::ffff:/, "");
    const ip = net.isIP(ipRecibida) ? ipRecibida : "";
    const invoice = `BC-${pedido.id}-${Date.now()}`;

    const datosPago = {
      bank: String(bank),
      invoice,
      description: `Pedido Buitron Coffee ${invoice}`.slice(0, 100),
      value: String(Number(pedido.total)),
      tax: "0",
      tax_base: "0",
      currency: "COP",
      type_person: String(tipoPersona),
      doc_type: String(docType).toUpperCase(),
      doc_number: String(docNumber).replace(/\D/g, ""),
      name: primerNombre,
      last_name: nombreCompleto,
      email: usuario.correo,
      country: "CO",
      cell_phone: String(usuario.telefono || "").replace(/\D/g, ""),
      city: String(city).trim(),
      address: pedidoEntrega.direccion || "",
      ip,
      url_response: `${frontend}/pago`,
      url_confirmation: process.env.EPAYCO_CONFIRMATION_URL || `${backendPublico}/api/pagos/confirmacion`,
      metodoconfirmacion: "GET",
      extra1: invoice,
      extra2: "",
      extra3: "",
      extra4: "",
      extra5: "",
      extra6: "",
      extra7: "",
    };

    const respuesta = await epayco.bank.create(datosPago);
    if (respuesta?.error || respuesta?.success === false) {
      console.error("ePayco rechazó la creación de pago:", respuesta?.error || respuesta?.message || "sin detalle");
      return res.status(502).json({ message: "ePayco no pudo iniciar el pago. Verifica los datos e inténtalo de nuevo." });
    }
    const urlBanco = encontrarCampo(respuesta, ["urlbanco", "urlBanco", "url_banco", "bank_url", "redirect_url"]);
    const referencia = encontrarCampo(respuesta, ["ref_payco", "x_ref_payco", "refPayco"]);
    if (!urlBanco || !referencia || !/^https:\/\//i.test(String(urlBanco))) {
      console.error("Respuesta de ePayco sin URL o referencia reconocible");
      return res.status(502).json({ message: "ePayco devolvió una respuesta incompleta al iniciar el pago" });
    }

    const { error: errorActualizar } = await supabase
      .from("pedido")
      .update({ metodo_pago: `ePayco PSE - ${bancos.find((item) => item.codigo === String(bank)).nombre}`, referencia_pago: String(referencia) })
      .eq("id", pedido.id)
      .eq("id_usuario", req.usuarioId);
    if (errorActualizar) return res.status(500).json({ message: "Se inició el pago, pero no se pudo guardar la referencia" });

    return res.json({ urlBanco: String(urlBanco), ref_payco: String(referencia) });
  } catch (error) {
    console.error("Error iniciando pago ePayco:", error.message);
    return res.status(502).json({ message: "No se pudo iniciar el pago con ePayco" });
  }
});

router.get("/estado", verificarToken, async (req, res) => {
  if (String(process.env.EPAYCO_TEST || "true").toLowerCase() !== "true") {
    return res.status(503).json({ message: "Esta integración está limitada al ambiente de pruebas de ePayco" });
  }
  const referencia = String(req.query.ref_payco || "");
  if (!referencia) return res.status(400).json({ message: "Falta la referencia del pago" });
  try {
    const { data: pedido, error } = await supabase
      .from("pedido")
      .select("id, id_usuario, total, pagado, estado, metodo_pago, referencia_pago")
      .eq("referencia_pago", referencia)
      .eq("id_usuario", req.usuarioId)
      .maybeSingle();
    if (error) return res.status(500).json({ message: "No se pudo consultar el pedido" });
    if (!pedido) return res.status(404).json({ message: "No se encontró el pago para este usuario" });
    if (pedido.estado === "Cancelado") return res.status(409).json({ message: "Este pedido fue cancelado" });

    if (pedido.pagado) return res.json({ estado: "Aceptada", pedidoId: pedido.id });
    const { data: validacion } = await axios.get(
      `https://secure.epayco.io/validation/v1/reference/${encodeURIComponent(referencia)}`,
      { timeout: 10000 },
    );
    const transaccion = validacion?.data;
    if (!validacion?.success || !transaccion) return res.status(502).json({ message: "No se pudo verificar el pago con ePayco" });
    if (!String(transaccion.x_id_invoice || "").startsWith(`BC-${pedido.id}-`) || !montoCoincide(transaccion.x_amount, pedido.total) || String(transaccion.x_currency_code).toUpperCase() !== "COP") {
      return res.status(409).json({ message: "Los datos de la transacción no coinciden con el pedido" });
    }

    const codigo = String(transaccion.x_cod_response);
    const estados = { "1": "Aceptada", "2": "Rechazada", "3": "Pendiente", "4": "Fallida" };
    if (codigo === "1" && !pedido.pagado) {
      const { error: errorPago } = await supabase.from("pedido").update({ pagado: true }).eq("id", pedido.id).eq("id_usuario", req.usuarioId);
      if (errorPago) return res.status(500).json({ message: "Pago verificado pero no se pudo actualizar el pedido" });
    }
    return res.json({ estado: pedido.pagado ? "Aceptada" : (estados[codigo] || "Pendiente"), pedidoId: pedido.id });
  } catch (error) {
    console.error("Error verificando pago ePayco:", error.message);
    return res.status(502).json({ message: "No se pudo verificar el pago con ePayco" });
  }
});

async function confirmarTransaccion(req, res) {
  if (String(process.env.EPAYCO_TEST || "true").toLowerCase() !== "true") {
    return res.status(503).send("Esta integración está limitada al ambiente de pruebas de ePayco");
  }
  const datos = datosEpayco(req);
  if (!validarFirmaEpayco(datos)) return res.status(401).send("Firma ePayco inválida");
  const factura = String(datos.x_id_invoice || datos.invoice || "");
  const referencia = String(datos.x_ref_payco || "");
  if (!factura || !referencia) return res.status(400).send("Factura inválida");

  const { data: pedido, error } = await supabase
    .from("pedido")
    .select("id, total, pagado, estado, referencia_pago")
    .eq("referencia_pago", referencia)
    .maybeSingle();
  if (error) return res.status(500).send("No se pudo consultar el pedido");
  if (!pedido) return res.status(404).send("Pedido no encontrado");
  if (pedido.estado === "Cancelado") return res.status(409).send("El pedido fue cancelado");
  if (!factura.startsWith(`BC-${pedido.id}-`) || !montoCoincide(datos.x_amount, pedido.total) || String(datos.x_currency_code).toUpperCase() !== "COP") {
    return res.status(409).send("El monto o la moneda no coinciden");
  }

  const aprobado = String(datos.x_cod_response) === "1";
  const { error: errorPago } = await supabase.from("pedido").update({
    pagado: aprobado || Boolean(pedido.pagado),
    referencia_pago: String(datos.x_ref_payco),
  }).eq("id", pedido.id).eq("referencia_pago", referencia);
  if (errorPago) return res.status(500).send("No se pudo actualizar el pedido");
  return res.status(200).send("OK");
}

router.get("/confirmacion", confirmarTransaccion);
router.post("/confirmacion", confirmarTransaccion);

function generarReferencia() {
  const random = Math.floor(100000 + Math.random() * 900000);
  return `SIM-${Date.now()}-${random}`;
}

function validarTarjetaSimulada({ numeroTarjeta, nombreTitular, fechaExp, cvv }) {
  const errores = [];

  const numeroLimpio = (numeroTarjeta || "").replace(/\s+/g, "");
  if (!/^\d{13,19}$/.test(numeroLimpio)) {
    errores.push("El número de tarjeta debe tener entre 13 y 19 dígitos");
  }

  if (!nombreTitular || nombreTitular.trim().length < 3) {
    errores.push("El nombre del titular no es válido");
  }

  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(fechaExp || "")) {
    errores.push("La fecha de expiración debe tener el formato MM/AA");
  } else {
    const [mes, anio] = fechaExp.split("/").map(Number);
    const ahora = new Date();
    const anioActual = ahora.getFullYear() % 100;
    const mesActual = ahora.getMonth() + 1;
    if (anio < anioActual || (anio === anioActual && mes < mesActual)) {
      errores.push("La tarjeta está vencida");
    }
  }

  if (!/^\d{3,4}$/.test(cvv || "")) {
    errores.push("El CVV no es válido");
  }

  return { valido: errores.length === 0, errores, numeroLimpio };
}

router.post("/simular", verificarToken, async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(404).json({ aprobado: false, message: "Ruta no disponible" });
  }
  console.log("Pago simulado solicitado para usuario:", req.usuarioId);

  const usuarioId = req.usuarioId;
  const { pedidoId, numeroTarjeta, nombreTitular, fechaExp, cvv } = req.body;

  if (!pedidoId) {
    console.log("Falta pedidoId");
    return res.status(400).json({ aprobado: false, message: "Falta el ID del pedido" });
  }

  const { valido, errores, numeroLimpio } = validarTarjetaSimulada({
    numeroTarjeta,
    nombreTitular,
    fechaExp,
    cvv,
  });

  if (!valido) {
    console.log("Tarjeta inválida:", errores);
    return res.status(400).json({ aprobado: false, message: errores.join(". ") });
  }

  const { data: pedido, error: errPedido } = await supabase
    .from("pedido")
    .select("id, total, pagado, estado")
    .eq("id", pedidoId)
    .eq("id_usuario", usuarioId)
    .maybeSingle();

  if (errPedido) {
    console.error("Error al buscar pedido para pago:", errPedido);
    return res.status(500).json({ aprobado: false, message: "Error al procesar el pago", debug: errPedido });
  }

  console.log("Pedido encontrado:", pedido);

  if (!pedido) {
    console.log("Pedido no encontrado para id:", pedidoId, "usuarioId:", usuarioId);
    return res.status(404).json({ aprobado: false, message: "Pedido no encontrado" });
  }

  if (pedido.pagado) {
    console.log("Pedido ya estaba pagado");
    return res.status(400).json({ aprobado: false, message: "Este pedido ya se encuentra pagado" });
  }

  setTimeout(async () => {
    try {
      const rechazada = numeroLimpio.endsWith("0000");

      if (rechazada) {
        console.log("Tarjeta rechazada (termina en 0000)");
        return res.status(400).json({
          aprobado: false,
          message: "El banco emisor rechazó la transacción. Intenta con otra tarjeta.",
        });
      }

      const referencia = generarReferencia();
      const ultimos4 = numeroLimpio.slice(-4);

      const { error: errUpdate } = await supabase
        .from("pedido")
        .update({
          pagado: true,
          metodo_pago: `Tarjeta **** ${ultimos4}`,
          referencia_pago: referencia,
        })
        .eq("id", pedidoId);

      if (errUpdate) {
        console.error("Error al marcar pedido como pagado:", errUpdate);
        return res
          .status(500)
          .json({ aprobado: false, message: "Pago simulado pero no se pudo actualizar el pedido", debug: errUpdate });
      }

      console.log("Pago aprobado y pedido actualizado, referencia:", referencia);

      res.json({
        aprobado: true,
        message: "Pago aprobado",
        referencia,
        ultimos4,
        total: pedido.total,
      });
    } catch (err) {
      console.error("EXCEPCIÓN dentro del setTimeout:", err);
      res.status(500).json({ aprobado: false, message: "Error inesperado", debug: err.message });
    }
  }, 1200);
});

module.exports = router;
