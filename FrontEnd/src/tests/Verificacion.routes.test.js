const request = require("supertest");
const express = require("express");

/* -------------------------------------------------------------------------- */
/* Mocks de dependencias externas                                              */
/* -------------------------------------------------------------------------- */

jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
  auth: { admin: { updateUserById: jest.fn() } },
}));
jest.mock("../utils/emailService", () => ({
  enviarCodigoVerificacion: jest.fn(),
}));
jest.mock("../utils/emailValidator", () => ({
  verificarEmail: jest.fn(),
  corregirEmail: jest.fn(),
  generarCodigo: jest.fn(),
}));

const supabase = require("../config/supabaseClient");
const { enviarCodigoVerificacion } = require("../utils/emailService");
const { verificarEmail, corregirEmail, generarCodigo } = require("../utils/emailValidator");
const verificacionRoutes = require("../routes/verificacion.routes");

const app = express();
app.use(express.json());
app.use("/api/verificacion-email", verificacionRoutes);

/* -------------------------------------------------------------------------- */
/* Mock de la cadena de consultas de Supabase                                  */
/* Cada supabase.from(...) toma el SIGUIENTE resultado de la cola, en el mismo */
/* orden en que la ruta hace las consultas.                                    */
/* -------------------------------------------------------------------------- */

const mockQueue = [];
const mockCalls = [];

function mockBuilder(table) {
  const result = mockQueue.length ? mockQueue.shift() : { data: null, error: null };
  const call = { table, ops: [] };
  mockCalls.push(call);

  const b = {};
  ["select", "eq", "gt", "update", "insert", "upsert", "order", "delete"].forEach((m) => {
    b[m] = (...args) => {
      call.ops.push([m, args]);
      return b;
    };
  });
  b.maybeSingle = () => Promise.resolve(result);
  b.single = () => Promise.resolve(result);
  b.then = (res, rej) => Promise.resolve(result).then(res, rej);
  return b;
}

const queue = (...r) => mockQueue.push(...r);
const ok = (data = null) => ({ data, error: null });
const fail = (message = "fallo de BD") => ({ data: null, error: { message } });
const args = (call, name) => (call.ops.find((o) => o[0] === name) || [])[1];

const futuro = () => new Date(Date.now() + 5 * 60 * 1000).toISOString();
const pasado = () => new Date(Date.now() - 60 * 1000).toISOString();

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});

  mockQueue.length = 0;
  mockCalls.length = 0;
  supabase.from.mockImplementation(mockBuilder);

  corregirEmail.mockImplementation((c) => String(c).trim().toLowerCase());
  verificarEmail.mockResolvedValue({ valido: true });
  generarCodigo.mockReturnValue("654321");
  enviarCodigoVerificacion.mockResolvedValue(undefined);
  supabase.auth.admin.updateUserById.mockResolvedValue({ error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

/* ========================================================================== */
/* POST /enviar-codigo                                                         */
/* ========================================================================== */

describe("POST /api/verificacion-email/enviar-codigo", () => {
  const enviar = (body) => request(app).post("/api/verificacion-email/enviar-codigo").send(body);

  it.each([[undefined], [""], ["correo-sin-arroba"]])("400 si el correo es inválido (%p)", async (Correo) => {
    const res = await enviar({ Correo });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain("Correo inválido");
    expect(verificarEmail).not.toHaveBeenCalled();
  });

  it("400 con el mensaje del validador y el correo sugerido", async () => {
    verificarEmail.mockResolvedValue({
      valido: false,
      mensaje: "El dominio no existe",
      correo_sugerido: "ana@gmail.com",
    });

    const res = await enviar({ Correo: "ana@gmial.com" });

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: "El dominio no existe",
      correo_sugerido: "ana@gmail.com",
    });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("400 con correo_sugerido en null si el validador no sugiere nada", async () => {
    verificarEmail.mockResolvedValue({ valido: false, mensaje: "Correo desechable" });

    const res = await enviar({ Correo: "ana@temp.com" });

    expect(res.statusCode).toBe(400);
    expect(res.body.correo_sugerido).toBeNull();
  });

  it("500 si falla la consulta del correo en la tabla usuario", async () => {
    queue(fail());
    const res = await enviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar correo");
  });

  it("400 si el correo ya está registrado", async () => {
    queue(ok({ id: 5 }));
    const res = await enviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain("ya está registrado");
    expect(enviarCodigoVerificacion).not.toHaveBeenCalled();
  });

  it("500 si no se puede guardar el código", async () => {
    queue(ok(null), fail());
    const res = await enviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al generar código de verificación");
    expect(enviarCodigoVerificacion).not.toHaveBeenCalled();
  });

  it("500 si falla el envío del correo", async () => {
    queue(ok(null), ok());
    enviarCodigoVerificacion.mockRejectedValue(new Error("SMTP caído"));

    const res = await enviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al enviar el código de verificación");
  });

  it("200 guarda el código (vence en 10 min, intentos en 0) y lo envía por correo", async () => {
    queue(ok(null), ok());

    const res = await enviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.email).toBe("ana@test.com");
    expect(res.body.correo_original).toBeUndefined();
    expect(res.body.advertencia).toBeUndefined();

    // Busca si ya existe un usuario con ese correo
    expect(mockCalls[0].table).toBe("usuario");
    expect(args(mockCalls[0], "eq")).toEqual(["correo", "ana@test.com"]);

    // Guarda la verificación
    expect(mockCalls[1].table).toBe("verificaciones_email");
    const [guardado, opciones] = args(mockCalls[1], "upsert");
    expect(guardado).toMatchObject({
      correo: "ana@test.com",
      codigo: "654321",
      verificado: false,
      intentos: 0,
    });
    expect(opciones).toEqual({ onConflict: "correo" });
    const minutos = (new Date(guardado.fecha_expiracion).getTime() - Date.now()) / 60000;
    expect(minutos).toBeGreaterThan(9);
    expect(minutos).toBeLessThanOrEqual(10);

    expect(enviarCodigoVerificacion).toHaveBeenCalledWith("ana@test.com", "654321");
  });

  it("200 avisa cuando el correo fue corregido automáticamente", async () => {
    queue(ok(null), ok());
    corregirEmail.mockReturnValue("ana@gmail.com");

    const res = await enviar({ Correo: "ana@gmial.com" });

    expect(res.statusCode).toBe(200);
    expect(res.body.email).toBe("ana@gmail.com");
    expect(res.body.correo_original).toBe("ana@gmial.com");
    expect(res.body.mensaje_correccion).toBe('Tu correo fue corregido a "ana@gmail.com"');
    expect(enviarCodigoVerificacion).toHaveBeenCalledWith("ana@gmail.com", "654321");
  });

  it("200 con advertencia si no se pudo verificar completamente el correo", async () => {
    queue(ok(null), ok());
    verificarEmail.mockResolvedValue({ valido: true, advertencia: true });

    const res = await enviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(200);
    expect(res.body.advertencia).toContain("No se pudo verificar completamente");
  });
});

/* ========================================================================== */
/* POST /verificar-codigo                                                      */
/* ========================================================================== */

describe("POST /api/verificacion-email/verificar-codigo", () => {
  const verificar = (body) => request(app).post("/api/verificacion-email/verificar-codigo").send(body);
  const pendiente = (o = {}) =>
    ok({ codigo: "123456", fecha_expiracion: futuro(), intentos: 0, ...o });

  it("400 si faltan correo o código", async () => {
    const res = await verificar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Correo y código son obligatorios");
  });

  it("500 si falla la consulta de la verificación", async () => {
    queue(fail());
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar código");
  });

  it("404 si no hay una verificación pendiente", async () => {
    queue(ok(null));
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toContain("No se encontró una verificación pendiente");
  });

  it("400 si el código expiró", async () => {
    queue(pendiente({ fecha_expiracion: pasado() }));
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain("expirado");
  });

  it("400 si ya hubo 5 intentos fallidos (aunque el código sea correcto)", async () => {
    queue(pendiente({ intentos: 5 }));
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain("Demasiados intentos");
    expect(mockCalls).toHaveLength(1); // no se marcó como verificado
  });

  it("400 si el código es incorrecto: suma un intento e indica cuántos quedan", async () => {
    queue(pendiente({ intentos: 1 }), ok());
    const res = await verificar({ Correo: "ana@test.com", Codigo: "000000" });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe("Código incorrecto. Te quedan 3 intentos.");
    expect(args(mockCalls[1], "update")[0]).toEqual({ intentos: 2 });
  });

  it("500 si falla al marcar el código como verificado", async () => {
    queue(pendiente(), fail());
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar código");
  });

  it("200 verifica el código y lo marca como verificado (con el correo corregido)", async () => {
    queue(pendiente(), ok(), ok(null));
    const res = await verificar({ Correo: " ANA@Test.com ", Codigo: "123456" });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain("Correo verificado correctamente");

    expect(args(mockCalls[0], "eq")).toEqual(["correo", "ana@test.com"]);
    expect(args(mockCalls[1], "update")[0]).toEqual({ verificado: true });
  });

  it("200 y confirma el correo en Supabase Auth si el usuario ya tiene auth_user_id", async () => {
    queue(pendiente(), ok(), ok({ auth_user_id: "auth-9" }));

    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(200);
    expect(supabase.auth.admin.updateUserById).toHaveBeenCalledWith("auth-9", {
      email_confirm: true,
    });
  });

  it("200 y no llama a Supabase Auth si el usuario aún no existe (registro nuevo)", async () => {
    queue(pendiente(), ok(), ok(null));

    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(200);
    expect(supabase.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("200 aunque falle la confirmación en Supabase Auth (no impide continuar)", async () => {
    queue(pendiente(), ok(), ok({ auth_user_id: "auth-9" }));
    supabase.auth.admin.updateUserById.mockRejectedValue(new Error("auth caído"));

    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

/* ========================================================================== */
/* POST /reenviar-codigo                                                       */
/* ========================================================================== */

describe("POST /api/verificacion-email/reenviar-codigo", () => {
  const reenviar = (body) => request(app).post("/api/verificacion-email/reenviar-codigo").send(body);

  it.each([[undefined], ["sin-arroba"]])("400 si el correo es inválido (%p)", async (Correo) => {
    const res = await reenviar({ Correo });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Correo inválido");
  });

  it("500 si falla la consulta", async () => {
    queue(fail());
    const res = await reenviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar");
  });

  it("404 si no hay una verificación pendiente", async () => {
    queue(ok(null));
    const res = await reenviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toBe("No hay una verificación pendiente para este correo");
    expect(enviarCodigoVerificacion).not.toHaveBeenCalled();
  });

  it("500 si falla al guardar el nuevo código", async () => {
    queue(ok({ id: 1 }), fail());
    const res = await reenviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al reenviar código");
    expect(enviarCodigoVerificacion).not.toHaveBeenCalled();
  });

  it("500 si falla el envío del correo", async () => {
    queue(ok({ id: 1 }), ok());
    enviarCodigoVerificacion.mockRejectedValue(new Error("SMTP caído"));

    const res = await reenviar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al enviar el código");
  });

  it("200 genera un código nuevo, reinicia los intentos y lo envía", async () => {
    queue(ok({ id: 1 }), ok());
    generarCodigo.mockReturnValue("111222");

    const res = await reenviar({ Correo: " ANA@Test.com " });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain("Nuevo código enviado");

    // Solo reenvía si hay una verificación pendiente (verificado = false)
    expect(mockCalls[0].ops).toEqual(
      expect.arrayContaining([
        ["eq", ["correo", "ana@test.com"]],
        ["eq", ["verificado", false]],
      ])
    );

    const cambios = args(mockCalls[1], "update")[0];
    expect(cambios).toMatchObject({ codigo: "111222", intentos: 0 });
    const minutos = (new Date(cambios.fecha_expiracion).getTime() - Date.now()) / 60000;
    expect(minutos).toBeGreaterThan(9);
    expect(minutos).toBeLessThanOrEqual(10);

    expect(enviarCodigoVerificacion).toHaveBeenCalledWith("ana@test.com", "111222");
  });
});
