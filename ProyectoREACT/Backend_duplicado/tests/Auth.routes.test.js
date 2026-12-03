// tests/auth.routes.test.js
// Ejecutar con: npm test

const SECRET = "secreto_de_prueba";
process.env.JWT_SECRET = SECRET; // debe ir ANTES de requerir las rutas (se lee al cargar el módulo)

const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

/* -------------------------------------------------------------------------- */
/* Mocks de dependencias externas (nada toca Supabase, correo ni bcrypt real)  */
/* -------------------------------------------------------------------------- */

jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
  auth: {
    admin: {
      createUser: jest.fn(),
      deleteUser: jest.fn(),
      updateUserById: jest.fn(),
    },
  },
}));
jest.mock("../config/supabaseAuthClient", () => ({
  auth: { signInWithPassword: jest.fn() },
}));
jest.mock("../utils/emailService", () => ({
  enviarCodigoVerificacion: jest.fn(),
}));
jest.mock("bcrypt", () => ({ hash: jest.fn() }));

const supabase = require("../config/supabaseClient");
const supabaseAuth = require("../config/supabaseAuthClient");
const { enviarCodigoVerificacion } = require("../utils/emailService");
const bcrypt = require("bcrypt");
const authRoutes = require("../routes/auth.routes");

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);

/* -------------------------------------------------------------------------- */
/* Mock genérico de la cadena de consultas de Supabase                         */
/*                                                                            */
/* Cada llamada a supabase.from(...) consume el SIGUIENTE resultado de la cola */
/* `mockQueue`, en el mismo orden en que la ruta hace las consultas.           */
/* Si un resultado es { throws: Error }, from() lanza esa excepción.           */
/* -------------------------------------------------------------------------- */

const mockQueue = [];
const mockCalls = [];

function mockBuilder(table) {
  const result = mockQueue.length ? mockQueue.shift() : { data: null, error: null };
  if (result.throws) throw result.throws;

  const call = { table, ops: [] };
  mockCalls.push(call);

  const b = {};
  ["select", "eq", "gt", "update", "insert", "upsert", "order", "delete"].forEach((m) => {
    b[m] = (...args) => {
      call.ops.push([m, args]);
      return b;
    };
  });
  const terminal = () => Promise.resolve(result);
  b.maybeSingle = terminal;
  b.single = terminal;
  b.then = (res, rej) => Promise.resolve(result).then(res, rej); // para await sin terminal
  return b;
}

const queue = (...results) => mockQueue.push(...results);
const ok = (data = null) => ({ data, error: null });
const fail = (message = "fallo de BD") => ({ data: null, error: { message } });

// Devuelve los argumentos de la primera operación `name` de una consulta
const args = (call, name) => (call.ops.find((o) => o[0] === name) || [])[1];

/* -------------------------------------------------------------------------- */
/* Datos y helpers de prueba                                                   */
/* -------------------------------------------------------------------------- */

const ADMIN_ID = 1;
const tokenAdmin = jwt.sign({ id: ADMIN_ID, rol: 2 }, SECRET);
const tokenUsuario = jwt.sign({ id: 2, rol: 1 }, SECRET);
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

const futuro = () => new Date(Date.now() + 5 * 60 * 1000).toISOString();
const pasado = () => new Date(Date.now() - 60 * 1000).toISOString();

// verificarAdmin hace una consulta a "usuario" antes de la ruta: la encolamos primero
const adminOk = () => queue(ok({ id_rol: 2 }));

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});

  mockQueue.length = 0;
  mockCalls.length = 0;
  supabase.from.mockImplementation(mockBuilder);

  bcrypt.hash.mockResolvedValue("hash_falso");
  enviarCodigoVerificacion.mockResolvedValue(undefined);
  supabase.auth.admin.deleteUser.mockResolvedValue({ error: null });
  supabase.auth.admin.updateUserById.mockResolvedValue({ error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

/* ========================================================================== */
/* verificarToken / verificarAdmin (se prueban a través de GET /usuarios)      */
/* ========================================================================== */

describe("middlewares verificarToken y verificarAdmin (GET /usuarios)", () => {
  it("401 sin token", async () => {
    const res = await request(app).get("/api/auth/usuarios");
    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("Token requerido");
  });

  it("401 con token inválido", async () => {
    const res = await request(app).get("/api/auth/usuarios").set(bearer("token.falso.123"));
    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("Token inválido");
  });

  it("401 con token expirado", async () => {
    const expirado = jwt.sign({ id: ADMIN_ID }, SECRET, { expiresIn: -10 });
    const res = await request(app).get("/api/auth/usuarios").set(bearer(expirado));
    expect(res.statusCode).toBe(401);
  });

  it("403 si el usuario no es administrador", async () => {
    queue(ok({ id_rol: 1 }));
    const res = await request(app).get("/api/auth/usuarios").set(bearer(tokenUsuario));
    expect(res.statusCode).toBe(403);
    expect(res.body.message).toBe("Acceso denegado. Solo administradores.");
  });

  it("403 si el usuario del token ya no existe", async () => {
    queue(ok(null));
    const res = await request(app).get("/api/auth/usuarios").set(bearer(tokenAdmin));
    expect(res.statusCode).toBe(403);
  });

  it("500 si falla la consulta de permisos", async () => {
    queue(fail());
    const res = await request(app).get("/api/auth/usuarios").set(bearer(tokenAdmin));
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("No se pudieron verificar los permisos");
  });
});

/* ========================================================================== */
/* POST /register                                                              */
/* ========================================================================== */

describe("POST /api/auth/register", () => {
  const datos = (o = {}) => ({
    Nombre_usuario: "  Ana ",
    Apellido: "Gomez ",
    Correo: "  ANA@Test.com ",
    Documento: " 123456 ",
    Telefono: " 3001234567 ",
    Clave: "secreta1",
    ...o,
  });

  const nuevoUsuario = {
    id: 20,
    nombre_usuario: "Ana",
    apellido: "Gomez",
    correo: "ana@test.com",
    documento: "123456",
    telefono: "3001234567",
    id_rol: 1,
    estado: true,
    auth_user_id: "auth-nuevo",
  };

  it.each(["Nombre_usuario", "Apellido", "Correo", "Documento", "Telefono", "Clave"])(
    "400 si falta %s",
    async (campo) => {
      const res = await request(app)
        .post("/api/auth/register")
        .send(datos({ [campo]: undefined }));

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe("Todos los campos son obligatorios");
      expect(supabase.from).not.toHaveBeenCalled();
    }
  );

  it("400 si la contraseña tiene menos de 6 caracteres", async () => {
    const res = await request(app).post("/api/auth/register").send(datos({ Clave: "12345" }));

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("La contraseña debe tener mínimo 6 caracteres");
  });

  it("500 si falla la búsqueda del correo", async () => {
    queue(fail());
    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar el correo");
  });

  it("400 si ya existe un usuario con ese correo", async () => {
    queue(ok({ id: 5, correo: "ana@test.com" }));
    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Ya existe un usuario registrado con ese correo");
    expect(supabase.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("500 si falla la validación de la verificación del correo", async () => {
    queue(ok(null), fail());
    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("No se pudo validar la verificación del correo");
  });

  it("403 si el correo no fue verificado (o la verificación expiró)", async () => {
    queue(ok(null), ok(null));
    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(403);
    expect(res.body.message).toBe("Verifica tu correo antes de crear la cuenta");
    expect(supabase.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("400 con el mensaje de Supabase Auth si createUser falla", async () => {
    queue(ok(null), ok({ correo: "ana@test.com" }));
    supabase.auth.admin.createUser.mockResolvedValue({
      data: null,
      error: { message: "User already registered" },
    });

    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("User already registered");
  });

  it("500 si Supabase Auth no devuelve usuario", async () => {
    queue(ok(null), ok({ correo: "ana@test.com" }));
    supabase.auth.admin.createUser.mockResolvedValue({ data: {}, error: null });

    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("No se pudo crear la cuenta en Supabase Auth");
  });

  it("500 y borra la cuenta de Auth si falla la creación del perfil", async () => {
    queue(ok(null), ok({ correo: "ana@test.com" }), fail());
    supabase.auth.admin.createUser.mockResolvedValue({
      data: { user: { id: "auth-nuevo" } },
      error: null,
    });

    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("No se pudo crear el perfil del usuario");
    expect(supabase.auth.admin.deleteUser).toHaveBeenCalledWith("auth-nuevo");
  });

  it("201 crea la cuenta y el perfil normalizando los datos", async () => {
    queue(ok(null), ok({ correo: "ana@test.com" }), ok(nuevoUsuario));
    supabase.auth.admin.createUser.mockResolvedValue({
      data: { user: { id: "auth-nuevo" } },
      error: null,
    });

    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(201);
    expect(res.body.message).toBe("Cuenta creada correctamente. Ya puedes iniciar sesión.");
    expect(res.body.usuario).toEqual({
      ID_Usuario: 20,
      Nombre_usuario: "Ana",
      Apellido: "Gomez",
      Correo: "ana@test.com",
      Documento: "123456",
      Telefono: "3001234567",
      ID_Rol: 1,
      Estado: true,
      SupabaseUserId: "auth-nuevo",
    });

    // Busca el correo ya normalizado (trim + minúsculas)
    expect(args(mockCalls[0], "eq")).toEqual(["correo", "ana@test.com"]);

    // Consume la verificación
    expect(args(mockCalls[1], "update")[0]).toEqual({ verificado: false, intentos: 0 });

    // Crea la cuenta en Supabase Auth ya confirmada
    expect(supabase.auth.admin.createUser).toHaveBeenCalledWith({
      email: "ana@test.com",
      password: "secreta1",
      email_confirm: true,
    });

    // Inserta el perfil con rol 1 (usuario), activo y con la clave hasheada
    expect(bcrypt.hash).toHaveBeenCalledWith("secreta1", 10);
    expect(args(mockCalls[2], "insert")[0]).toMatchObject({
      nombre_usuario: "Ana",
      apellido: "Gomez",
      correo: "ana@test.com",
      documento: "123456",
      telefono: "3001234567",
      clave: "hash_falso",
      auth_user_id: "auth-nuevo",
      id_rol: 1,
      estado: true,
    });
  });

  it("500 si ocurre una excepción inesperada", async () => {
    queue({ throws: new Error("explotó") });
    const res = await request(app).post("/api/auth/register").send(datos());

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error interno del servidor");
  });
});

/* ========================================================================== */
/* POST /login                                                                 */
/* ========================================================================== */

describe("POST /api/auth/login", () => {
  const AUTH_ID = "auth-123";
  const perfil = {
    id: 9,
    nombre_usuario: "Ana",
    apellido: "Gomez",
    correo: "ana@test.com",
    documento: "123456",
    telefono: "3001234567",
    id_rol: "1",
    estado: true,
    auth_user_id: AUTH_ID,
  };

  beforeEach(() => {
    supabaseAuth.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: AUTH_ID } },
      error: null,
    });
  });

  it("400 si faltan correo o contraseña", async () => {
    const res = await request(app).post("/api/auth/login").send({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Correo y contraseña requeridos");
    expect(supabaseAuth.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("401 si las credenciales son incorrectas", async () => {
    supabaseAuth.auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { message: "Invalid login credentials" },
    });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "mala" });

    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("Correo o contraseña incorrectos");
  });

  it("401 si Supabase Auth no devuelve usuario", async () => {
    supabaseAuth.auth.signInWithPassword.mockResolvedValue({ data: { user: null }, error: null });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("No se pudo obtener el usuario");
  });

  it("200 login exitoso: devuelve token JWT y datos del usuario", async () => {
    queue(ok(perfil));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "  ANA@Test.com ", Clave: "secreta1" });

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Login exitoso");
    expect(res.body.usuario).toEqual({
      ID_Usuario: 9,
      Nombre_usuario: "Ana",
      Apellido: "Gomez",
      Correo: "ana@test.com",
      Documento: "123456",
      Telefono: "3001234567",
      ID_Rol: 1, // convertido a número
      Estado: true,
      SupabaseUserId: AUTH_ID,
    });

    // Normaliza el correo antes de autenticar
    expect(supabaseAuth.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "ana@test.com",
      password: "secreta1",
    });

    // El token se firma con nuestro secreto y trae id, rol y auth_user_id
    const decoded = jwt.verify(res.body.token, SECRET);
    expect(decoded).toMatchObject({ id: 9, rol: 1, auth_user_id: AUTH_ID });
    expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60); // expira en 1 día
  });

  it("200 usuarios antiguos: busca por correo y vincula auth_user_id", async () => {
    const antiguo = { ...perfil, auth_user_id: null };
    queue(ok(null), ok(antiguo), ok());

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(200);
    expect(args(mockCalls[1], "eq")).toEqual(["correo", "ana@test.com"]);
    expect(args(mockCalls[2], "update")[0]).toEqual({ auth_user_id: AUTH_ID });
    expect(args(mockCalls[2], "eq")).toEqual(["id", 9]);
  });

  it("200 aunque falle la vinculación del usuario antiguo", async () => {
    const antiguo = { ...perfil, auth_user_id: null };
    queue(ok(null), ok(antiguo), fail());

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(200);
  });

  it("500 si falla la búsqueda del perfil por correo", async () => {
    queue(ok(null), fail());

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al obtener los datos del usuario");
  });

  it("500 si falla la consulta del perfil y no hay respaldo", async () => {
    queue(fail(), ok(null));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al obtener los datos del usuario");
  });

  it("404 si existe en Auth pero no tiene perfil en la tabla usuario", async () => {
    queue(ok(null), ok(null));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toContain("no tiene perfil");
  });

  it.each([[false], [0]])("401 si la cuenta está inhabilitada (estado = %p)", async (estado) => {
    queue(ok({ ...perfil, estado }));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("Tu cuenta ha sido inhabilitada. Contacta al administrador.");
    expect(res.body.token).toBeUndefined();
  });

  it("500 si ocurre una excepción inesperada", async () => {
    supabaseAuth.auth.signInWithPassword.mockRejectedValue(new Error("red caída"));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ Correo: "ana@test.com", Clave: "secreta1" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error interno del servidor");
  });
});

/* ========================================================================== */
/* GET /usuarios                                                               */
/* ========================================================================== */

describe("GET /api/auth/usuarios", () => {
  it("200 devuelve la lista de usuarios con el formato del frontend", async () => {
    adminOk();
    queue(
      ok([
        {
          id: 3,
          nombre_usuario: "Luis",
          apellido: "Perez",
          correo: "luis@test.com",
          documento: "999",
          telefono: "300",
          id_rol: "2",
          estado: true,
        },
      ])
    );

    const res = await request(app).get("/api/auth/usuarios").set(bearer(tokenAdmin));

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([
      {
        ID_Usuario: 3,
        Nombre_usuario: "Luis",
        Apellido: "Perez",
        Correo: "luis@test.com",
        Documento: "999",
        Telefono: "300",
        ID_Rol: 2,
        Estado: true,
      },
    ]);
    expect(args(mockCalls[1], "order")).toEqual(["id", { ascending: false }]);
  });

  it("500 si falla la consulta de usuarios", async () => {
    adminOk();
    queue(fail());

    const res = await request(app).get("/api/auth/usuarios").set(bearer(tokenAdmin));

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al obtener los usuarios");
  });
});

/* ========================================================================== */
/* PATCH /usuarios/:id/inhabilitar y /habilitar                                */
/* ========================================================================== */

describe("PATCH /api/auth/usuarios/:id/inhabilitar | habilitar", () => {
  it("401 sin token", async () => {
    const res = await request(app).patch("/api/auth/usuarios/5/inhabilitar");
    expect(res.statusCode).toBe(401);
  });

  it("403 si quien llama no es administrador", async () => {
    queue(ok({ id_rol: 1 }));
    const res = await request(app)
      .patch("/api/auth/usuarios/5/inhabilitar")
      .set(bearer(tokenUsuario));
    expect(res.statusCode).toBe(403);
  });

  it("400 si el administrador intenta inhabilitarse a sí mismo", async () => {
    adminOk();
    const res = await request(app)
      .patch(`/api/auth/usuarios/${ADMIN_ID}/inhabilitar`)
      .set(bearer(tokenAdmin));

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("No puedes inhabilitar tu propio usuario");
    expect(mockCalls).toHaveLength(1); // solo la consulta de permisos, no hubo update
  });

  it("200 inhabilita a otro usuario", async () => {
    adminOk();
    queue(ok({ id: 5 }));

    const res = await request(app).patch("/api/auth/usuarios/5/inhabilitar").set(bearer(tokenAdmin));

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Usuario inhabilitado correctamente");
    expect(args(mockCalls[1], "update")[0]).toEqual({ estado: false });
    expect(args(mockCalls[1], "eq")).toEqual(["id", "5"]);
  });

  it("200 habilita a un usuario", async () => {
    adminOk();
    queue(ok({ id: 5 }));

    const res = await request(app).patch("/api/auth/usuarios/5/habilitar").set(bearer(tokenAdmin));

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Usuario habilitado correctamente");
    expect(args(mockCalls[1], "update")[0]).toEqual({ estado: true });
  });

  it("404 si el usuario no existe", async () => {
    adminOk();
    queue(ok(null));

    const res = await request(app).patch("/api/auth/usuarios/99/inhabilitar").set(bearer(tokenAdmin));

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toBe("Usuario no encontrado");
  });

  it("500 si falla la actualización", async () => {
    adminOk();
    queue(fail());

    const res = await request(app).patch("/api/auth/usuarios/5/habilitar").set(bearer(tokenAdmin));

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al actualizar el estado del usuario");
  });
});

/* ========================================================================== */
/* PATCH /usuarios/:id/cambiar-rol                                             */
/* ========================================================================== */

describe("PATCH /api/auth/usuarios/:id/cambiar-rol", () => {
  const cambiar = (id, body) =>
    request(app).patch(`/api/auth/usuarios/${id}/cambiar-rol`).set(bearer(tokenAdmin)).send(body);

  it("401 sin token", async () => {
    const res = await request(app).patch("/api/auth/usuarios/5/cambiar-rol").send({ nuevoRol: 2 });
    expect(res.statusCode).toBe(401);
  });

  it("403 si no es administrador", async () => {
    queue(ok({ id_rol: 1 }));
    const res = await request(app)
      .patch("/api/auth/usuarios/5/cambiar-rol")
      .set(bearer(tokenUsuario))
      .send({ nuevoRol: 2 });
    expect(res.statusCode).toBe(403);
  });

  it("400 si intenta cambiar su propio rol", async () => {
    adminOk();
    const res = await cambiar(ADMIN_ID, { nuevoRol: 1 });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("No puedes cambiar tu propio rol");
  });

  it.each([[3], ["abc"], [0], [undefined]])("400 si el rol es inválido (%p)", async (nuevoRol) => {
    adminOk();
    const res = await cambiar(5, { nuevoRol });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("El rol debe ser Usuario o Administrador");
  });

  it("200 cambia a Administrador", async () => {
    adminOk();
    queue(ok({ id: 5, id_rol: 2 }));

    const res = await cambiar(5, { nuevoRol: 2 });

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      message: "Rol cambiado correctamente a Administrador",
      ID_Rol: 2,
    });
    expect(args(mockCalls[1], "update")[0]).toEqual({ id_rol: 2 });
  });

  it("200 cambia a Usuario (acepta el rol como texto)", async () => {
    adminOk();
    queue(ok({ id: 5, id_rol: 1 }));

    const res = await cambiar(5, { nuevoRol: "1" });

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Rol cambiado correctamente a Usuario");
    expect(res.body.ID_Rol).toBe(1);
  });

  it("404 si el usuario no existe", async () => {
    adminOk();
    queue(ok(null));

    const res = await cambiar(99, { nuevoRol: 2 });

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toBe("Usuario no encontrado");
  });

  it("500 si falla la actualización", async () => {
    adminOk();
    queue(fail());

    const res = await cambiar(5, { nuevoRol: 2 });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al cambiar el rol");
  });

  it("500 si ocurre una excepción inesperada", async () => {
    adminOk();
    queue({ throws: new Error("explotó") });

    const res = await cambiar(5, { nuevoRol: 2 });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error interno al cambiar el rol");
  });
});

/* ========================================================================== */
/* POST /olvido-contrasena                                                     */
/* ========================================================================== */

describe("POST /api/auth/olvido-contrasena", () => {
  const pedir = (body) => request(app).post("/api/auth/olvido-contrasena").send(body);

  it("400 si no se envía el correo", async () => {
    const res = await pedir({});
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("El correo es obligatorio");
  });

  it("500 si falla la búsqueda del usuario", async () => {
    queue(fail());
    const res = await pedir({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar el correo");
  });

  it("404 si no existe una cuenta activa con ese correo", async () => {
    queue(ok(null));
    const res = await pedir({ Correo: "nadie@test.com" });

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toBe("No existe una cuenta activa con este correo");
    expect(enviarCodigoVerificacion).not.toHaveBeenCalled();
  });

  it("500 si no se puede guardar el código", async () => {
    queue(ok({ correo: "ana@test.com" }), fail());
    const res = await pedir({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("No se pudo generar el código");
    expect(enviarCodigoVerificacion).not.toHaveBeenCalled();
  });

  it("500 si falla el envío del correo", async () => {
    queue(ok({ correo: "ana@test.com" }), ok());
    enviarCodigoVerificacion.mockRejectedValue(new Error("SMTP caído"));

    const res = await pedir({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al enviar el correo");
  });

  it("200 genera un código de 6 dígitos, lo guarda y lo envía por correo", async () => {
    queue(ok({ correo: "ana@test.com" }), ok());

    const res = await pedir({ Correo: "  ANA@Test.com " });

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Código enviado a tu correo");

    // Solo busca cuentas activas, con el correo normalizado
    expect(mockCalls[0].ops).toEqual(
      expect.arrayContaining([
        ["eq", ["correo", "ana@test.com"]],
        ["eq", ["estado", true]],
      ])
    );

    // Guarda el código con vencimiento a ~10 minutos y contador en 0
    const [guardado, opciones] = args(mockCalls[1], "upsert");
    expect(guardado).toMatchObject({ correo: "ana@test.com", verificado: false, intentos: 0 });
    expect(guardado.codigo).toMatch(/^\d{6}$/);
    expect(opciones).toEqual({ onConflict: "correo" });
    const minutos = (new Date(guardado.fecha_expiracion).getTime() - Date.now()) / 60000;
    expect(minutos).toBeGreaterThan(9);
    expect(minutos).toBeLessThanOrEqual(10);

    // Envía por correo exactamente el mismo código que guardó
    expect(enviarCodigoVerificacion).toHaveBeenCalledWith("ana@test.com", guardado.codigo);
  });

  it("500 si ocurre una excepción inesperada", async () => {
    queue({ throws: new Error("explotó") });
    const res = await pedir({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error interno del servidor");
  });
});

/* ========================================================================== */
/* POST /verificar-codigo                                                      */
/* ========================================================================== */

describe("POST /api/auth/verificar-codigo", () => {
  const verificar = (body) => request(app).post("/api/auth/verificar-codigo").send(body);
  const pendiente = (o = {}) => ok({ codigo: "123456", fecha_expiracion: futuro(), intentos: 0, ...o });

  it("400 si faltan correo o código", async () => {
    const res = await verificar({ Correo: "ana@test.com" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Correo y código son obligatorios");
  });

  it("500 si falla la consulta del código", async () => {
    queue(fail());
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar el código");
  });

  it("404 si no hay un código pendiente", async () => {
    queue(ok(null));
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toBe("No se encontró un código pendiente");
  });

  it("400 si el código expiró", async () => {
    queue(pendiente({ fecha_expiracion: pasado() }));
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("El código expiró. Solicita uno nuevo.");
  });

  it("400 si se superaron los 5 intentos (aunque el código sea correcto)", async () => {
    queue(pendiente({ intentos: 5 }));
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Demasiados intentos. Solicita un nuevo código.");
    expect(mockCalls).toHaveLength(1); // no se marcó como verificado
  });

  it("400 si el código es incorrecto y suma un intento", async () => {
    queue(pendiente({ intentos: 2 }), ok());
    const res = await verificar({ Correo: "ana@test.com", Codigo: "000000" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Código incorrecto");
    expect(args(mockCalls[1], "update")[0]).toEqual({ intentos: 3 });
  });

  it("500 si falla al actualizar los intentos", async () => {
    queue(pendiente(), fail());
    const res = await verificar({ Correo: "ana@test.com", Codigo: "000000" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar el código");
  });

  it("200 si el código es correcto y lo marca como verificado", async () => {
    queue(pendiente(), ok());
    const res = await verificar({ Correo: " ANA@test.com ", Codigo: "123456" });

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Código verificado");
    expect(args(mockCalls[1], "update")[0]).toEqual({ verificado: true });
    expect(args(mockCalls[1], "eq")).toEqual(["correo", "ana@test.com"]);
  });

  it("acepta el código enviado como `codigo` (minúscula)", async () => {
    queue(pendiente(), ok());
    const res = await verificar({ Correo: "ana@test.com", codigo: "123456" });

    expect(res.statusCode).toBe(200);
  });

  it("500 si falla al marcar como verificado", async () => {
    queue(pendiente(), fail());
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar el código");
  });

  it("500 si ocurre una excepción inesperada", async () => {
    queue({ throws: new Error("explotó") });
    const res = await verificar({ Correo: "ana@test.com", Codigo: "123456" });

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error interno del servidor");
  });
});

/* ========================================================================== */
/* POST /restablecer-contrasena                                                */
/* ========================================================================== */

describe("POST /api/auth/restablecer-contrasena", () => {
  const restablecer = (o = {}) =>
    request(app)
      .post("/api/auth/restablecer-contrasena")
      .send({ Correo: "ana@test.com", Codigo: "123456", nuevaClave: "nuevaClave1", ...o });

  const verificada = (o = {}) => ok({ codigo: "123456", fecha_expiracion: futuro(), ...o });
  const usuarioActivo = ok({ id: 9, auth_user_id: "auth-9" });

  it("400 si faltan datos", async () => {
    const res = await restablecer({ nuevaClave: undefined });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Correo, código y contraseña son obligatorios");
  });

  it("400 si la contraseña es muy corta", async () => {
    const res = await restablecer({ nuevaClave: "123" });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("La contraseña debe tener al menos 6 caracteres");
  });

  it("500 si falla la consulta de la verificación", async () => {
    queue(fail());
    const res = await restablecer();

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al verificar el código");
  });

  it.each([
    ["no hay verificación confirmada", () => ok(null)],
    ["el código no coincide", () => verificada({ codigo: "999999" })],
    ["el código expiró", () => verificada({ fecha_expiracion: pasado() })],
  ])("400 si %s", async (_nombre, crear) => {
    queue(crear());
    const res = await restablecer();

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Código inválido o expirado");
    expect(supabase.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("500 si falla la búsqueda del usuario", async () => {
    queue(verificada(), fail());
    const res = await restablecer();

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error al actualizar la contraseña");
  });

  it("404 si no hay cuenta activa", async () => {
    queue(verificada(), ok(null));
    const res = await restablecer();

    expect(res.statusCode).toBe(404);
    expect(res.body.message).toBe("No se encontró una cuenta activa asociada");
  });

  it("404 si el usuario no está vinculado a Supabase Auth", async () => {
    queue(verificada(), ok({ id: 9, auth_user_id: null }));
    const res = await restablecer();

    expect(res.statusCode).toBe(404);
  });

  it("500 si falla al consumir el código", async () => {
    queue(verificada(), usuarioActivo, fail());
    const res = await restablecer();

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("No se pudo consumir el código");
  });

  it("400 si el código ya fue consumido (segunda petición simultánea)", async () => {
    queue(verificada(), usuarioActivo, ok(null));
    const res = await restablecer();

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe("Código inválido o expirado");
    expect(supabase.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("500 si falla la actualización en Supabase Auth", async () => {
    queue(verificada(), usuarioActivo, ok({ correo: "ana@test.com" }));
    supabase.auth.admin.updateUserById.mockResolvedValue({ error: { message: "auth caído" } });

    const res = await restablecer();

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("No se pudo actualizar la contraseña");
  });

  it("500 si la contraseña cambió pero falla la actualización del perfil", async () => {
    queue(verificada(), usuarioActivo, ok({ correo: "ana@test.com" }), fail());

    const res = await restablecer();

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("La contraseña fue cambiada, pero no se pudo actualizar el perfil");
  });

  it("200 actualiza la contraseña en Auth y en el perfil, y consume el código", async () => {
    queue(verificada(), usuarioActivo, ok({ correo: "ana@test.com" }), ok());

    const res = await restablecer({ Correo: " ANA@Test.com " });

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Contraseña actualizada correctamente");

    // Consume el código (verificado -> false) solo si sigue vigente
    const consumo = mockCalls[2];
    expect(consumo.table).toBe("verificaciones_email");
    expect(args(consumo, "update")[0]).toEqual({ verificado: false });
    expect(consumo.ops).toEqual(
      expect.arrayContaining([
        ["eq", ["codigo", "123456"]],
        ["eq", ["verificado", true]],
      ])
    );

    // Cambia la contraseña en Supabase Auth
    expect(supabase.auth.admin.updateUserById).toHaveBeenCalledWith("auth-9", {
      password: "nuevaClave1",
    });

    // Actualiza el hash en el perfil
    expect(bcrypt.hash).toHaveBeenCalledWith("nuevaClave1", 10);
    expect(args(mockCalls[3], "update")[0]).toEqual({ clave: "hash_falso" });
    expect(args(mockCalls[3], "eq")).toEqual(["id", 9]);
  });

  it("500 si ocurre una excepción inesperada", async () => {
    queue({ throws: new Error("explotó") });
    const res = await restablecer();

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Error interno del servidor");
  });
});