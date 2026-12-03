// Ejecutar con: npm test

const SECRET = "secreto_de_prueba";
process.env.JWT_SECRET = SECRET; // debe ir ANTES de requerir las rutas (se lee al cargar el módulo)

const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

// Mock de Supabase: nunca se toca la base de datos real
jest.mock("../config/supabaseClient", () => ({ from: jest.fn() }));
const supabase = require("../config/supabaseClient");
const pagoRoutes = require("../routes/pago.routes");

// App mínima solo con las rutas de pago (evita cargar auth, pedidos, etc.)
const app = express();
app.use(express.json());
app.use("/api/pagos", pagoRoutes);

const USUARIO_ID = 7;
const token = jwt.sign({ id: USUARIO_ID }, SECRET);
const auth = { Authorization: `Bearer ${token}` };

// Fecha de expiración siempre válida (2 años en el futuro)
const anioFuturo = String((new Date().getFullYear() + 2) % 100).padStart(2, "0");

const body = (overrides = {}) => ({
  pedidoId: 10,
  numeroTarjeta: "4111111111111111",
  nombreTitular: "Juan Perez",
  fechaExp: `12/${anioFuturo}`,
  cvv: "123",
  ...overrides,
});

// Mocks de la cadena de Supabase
const mockSelectEq = jest.fn();
const mockMaybeSingle = jest.fn();
const mockUpdate = jest.fn();
const mockUpdateEq = jest.fn();

const realSetTimeout = global.setTimeout;

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});

  // from("pedido").select(...).eq(...).eq(...).maybeSingle()
  const selectChain = { eq: mockSelectEq, maybeSingle: mockMaybeSingle };
  mockSelectEq.mockReturnValue(selectChain);

  // from("pedido").update({...}).eq("id", pedidoId)
  mockUpdate.mockReturnValue({ eq: mockUpdateEq });
  mockUpdateEq.mockResolvedValue({ error: null });

  supabase.from.mockReturnValue({
    select: jest.fn().mockReturnValue(selectChain),
    update: mockUpdate,
  });

  // La ruta espera 1200 ms con setTimeout: lo ejecutamos de inmediato
  // (solo para ese delay) para que los tests sean rápidos.
  jest.spyOn(global, "setTimeout").mockImplementation((fn, ms, ...args) => {
    if (ms === 1200) {
      fn();
      return 0;
    }
    return realSetTimeout(fn, ms, ...args);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("POST /api/pagos/simular", () => {
  describe("autenticación", () => {
    it("401 si no se envía token", async () => {
      const res = await request(app).post("/api/pagos/simular").send(body());

      expect(res.statusCode).toBe(401);
      expect(res.body.message).toBe("Token requerido");
    });

    it("401 si el token es inválido", async () => {
      const res = await request(app)
        .post("/api/pagos/simular")
        .set("Authorization", "Bearer token.falso.123")
        .send(body());

      expect(res.statusCode).toBe(401);
      expect(res.body.message).toBe("Token inválido");
    });

    it("401 si el token fue firmado con otro secreto", async () => {
      const otro = jwt.sign({ id: USUARIO_ID }, "otro_secreto");
      const res = await request(app)
        .post("/api/pagos/simular")
        .set("Authorization", `Bearer ${otro}`)
        .send(body());

      expect(res.statusCode).toBe(401);
    });
  });

  describe("validaciones", () => {
    it("400 si falta pedidoId", async () => {
      const res = await request(app)
        .post("/api/pagos/simular")
        .set(auth)
        .send(body({ pedidoId: undefined }));

      expect(res.statusCode).toBe(400);
      expect(res.body.aprobado).toBe(false);
      expect(res.body.message).toBe("Falta el ID del pedido");
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it.each([
      ["número de tarjeta muy corto", { numeroTarjeta: "1234" }, "entre 13 y 19 dígitos"],
      ["número de tarjeta con letras", { numeroTarjeta: "4111abcd11111111" }, "entre 13 y 19 dígitos"],
      ["nombre del titular vacío", { nombreTitular: "  " }, "nombre del titular"],
      ["fecha con formato incorrecto", { fechaExp: "2030-12" }, "MM/AA"],
      ["mes inexistente (13)", { fechaExp: "13/30" }, "MM/AA"],
      ["tarjeta vencida", { fechaExp: "01/20" }, "vencida"],
      ["CVV muy corto", { cvv: "12" }, "CVV"],
      ["CVV con letras", { cvv: "ab3" }, "CVV"],
    ])("400 con %s", async (_nombre, override, textoEsperado) => {
      const res = await request(app)
        .post("/api/pagos/simular")
        .set(auth)
        .send(body(override));

      expect(res.statusCode).toBe(400);
      expect(res.body.aprobado).toBe(false);
      expect(res.body.message).toContain(textoEsperado);
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it("junta todos los errores en un solo mensaje", async () => {
      const res = await request(app)
        .post("/api/pagos/simular")
        .set(auth)
        .send(body({ numeroTarjeta: "1", cvv: "1" }));

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toContain("entre 13 y 19 dígitos");
      expect(res.body.message).toContain("CVV");
    });
  });

  describe("búsqueda del pedido", () => {
    it("busca el pedido filtrando por id y por el usuario del token", async () => {
      mockMaybeSingle.mockResolvedValue({ data: null, error: null });

      await request(app).post("/api/pagos/simular").set(auth).send(body({ pedidoId: 10 }));

      expect(supabase.from).toHaveBeenCalledWith("pedido");
      expect(mockSelectEq).toHaveBeenNthCalledWith(1, "id", 10);
      expect(mockSelectEq).toHaveBeenNthCalledWith(2, "id_usuario", USUARIO_ID);
    });

    it("404 si el pedido no existe o es de otro usuario", async () => {
      mockMaybeSingle.mockResolvedValue({ data: null, error: null });

      const res = await request(app).post("/api/pagos/simular").set(auth).send(body());

      expect(res.statusCode).toBe(404);
      expect(res.body).toMatchObject({ aprobado: false, message: "Pedido no encontrado" });
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("500 si Supabase devuelve error al buscar el pedido", async () => {
      mockMaybeSingle.mockResolvedValue({ data: null, error: { message: "db caída" } });

      const res = await request(app).post("/api/pagos/simular").set(auth).send(body());

      expect(res.statusCode).toBe(500);
      expect(res.body.aprobado).toBe(false);
      expect(res.body.message).toBe("Error al procesar el pago");
    });

    it("400 si el pedido ya está pagado", async () => {
      mockMaybeSingle.mockResolvedValue({
        data: { id: 10, total: 50000, pagado: true, estado: "pagado" },
        error: null,
      });

      const res = await request(app).post("/api/pagos/simular").set(auth).send(body());

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe("Este pedido ya se encuentra pagado");
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  describe("procesamiento del pago", () => {
    const pedidoPendiente = { id: 10, total: 50000, pagado: false, estado: "pendiente" };

    beforeEach(() => {
      mockMaybeSingle.mockResolvedValue({ data: pedidoPendiente, error: null });
    });

    it("200 aprueba el pago y marca el pedido como pagado", async () => {
      const res = await request(app).post("/api/pagos/simular").set(auth).send(body());

      expect(res.statusCode).toBe(200);
      expect(res.body.aprobado).toBe(true);
      expect(res.body.message).toBe("Pago aprobado");
      expect(res.body.ultimos4).toBe("1111");
      expect(res.body.total).toBe(50000);
      expect(res.body.referencia).toMatch(/^SIM-\d+-\d{6}$/);

      expect(mockUpdate).toHaveBeenCalledWith({
        pagado: true,
        metodo_pago: "Tarjeta **** 1111",
        referencia_pago: res.body.referencia,
      });
      expect(mockUpdateEq).toHaveBeenCalledWith("id", 10);
    });

    it("acepta números de tarjeta con espacios", async () => {
      const res = await request(app)
        .post("/api/pagos/simular")
        .set(auth)
        .send(body({ numeroTarjeta: "4111 1111 1111 4242" }));

      expect(res.statusCode).toBe(200);
      expect(res.body.ultimos4).toBe("4242");
    });

    it("400 rechaza la tarjeta que termina en 0000 y NO actualiza el pedido", async () => {
      const res = await request(app)
        .post("/api/pagos/simular")
        .set(auth)
        .send(body({ numeroTarjeta: "4111111111110000" }));

      expect(res.statusCode).toBe(400);
      expect(res.body.aprobado).toBe(false);
      expect(res.body.message).toContain("rechazó la transacción");
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("500 si el pago se aprueba pero falla la actualización del pedido", async () => {
      mockUpdateEq.mockResolvedValue({ error: { message: "fallo update" } });

      const res = await request(app).post("/api/pagos/simular").set(auth).send(body());

      expect(res.statusCode).toBe(500);
      expect(res.body.aprobado).toBe(false);
      expect(res.body.message).toBe("Pago simulado pero no se pudo actualizar el pedido");
    });

    it("500 si ocurre una excepción inesperada dentro del setTimeout", async () => {
      mockUpdateEq.mockRejectedValue(new Error("explotó"));

      const res = await request(app).post("/api/pagos/simular").set(auth).send(body());

      expect(res.statusCode).toBe(500);
      expect(res.body.aprobado).toBe(false);
      expect(res.body.message).toBe("Error inesperado");
      expect(res.body.debug).toBe("explotó");
    });
  });
});