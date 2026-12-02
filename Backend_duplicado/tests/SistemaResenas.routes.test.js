// Ejecutar con: npx jest SistemaResenas.routes.test.js --verbose
const SECRET = "secreto_de_prueba";
process.env.JWT_SECRET = SECRET;

const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { crearQuery } = require("./helpers/supabaseMock");

jest.mock("../config/supabaseClient", () => ({ from: jest.fn() }));
const supabase = require("../config/supabaseClient");
const resenasRoutes = require("../routes/resenas.routes");

const app = express();
app.use(express.json());
app.use("/api/resenas", resenasRoutes);

const USUARIO_ID = 7;
const auth = { Authorization: `Bearer ${jwt.sign({ id: USUARIO_ID }, SECRET)}` };

beforeEach(() => {
  supabase.from.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/resenas/producto/:productoId", () => {
  it("200 devuelve las reseñas con el nombre del usuario", async () => {
    const query = crearQuery({
      data: [
        {
          id: 1,
          producto_id: 3,
          calificacion: 5,
          comentario: "Excelente",
          estado: "aprobada",
          usuario: { nombre_usuario: "Ana" },
        },
      ],
      error: null,
    });
    supabase.from.mockReturnValue(query);

    const res = await request(app).get("/api/resenas/producto/3");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ id: 1, comentario: "Excelente", Nombre_usuario: "Ana" });
    expect(res.body[0].usuario).toBeUndefined();
  });

  it("solo consulta las reseñas aprobadas del producto, de la más reciente a la más antigua", async () => {
    const query = crearQuery({ data: [], error: null });
    supabase.from.mockReturnValue(query);

    await request(app).get("/api/resenas/producto/3");

    expect(supabase.from).toHaveBeenCalledWith("reseñas");
    expect(query.eq).toHaveBeenCalledWith("producto_id", "3");
    expect(query.eq).toHaveBeenCalledWith("estado", "aprobada");
    expect(query.order).toHaveBeenCalledWith("fecha", { ascending: false });
  });

  it("200 con lista vacía si el producto no tiene reseñas", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));
    const res = await request(app).get("/api/resenas/producto/3");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).get("/api/resenas/producto/3");
    expect(res.status).toBe(500);
    expect(res.body.error).toBe("fallo");
  });
});

describe("GET /api/resenas/producto/:productoId/promedio", () => {
  it("200 calcula el promedio con 2 decimales y el total", async () => {
    supabase.from.mockReturnValue(
      crearQuery({ data: [{ calificacion: 5 }, { calificacion: 4 }, { calificacion: 4 }], error: null })
    );

    const res = await request(app).get("/api/resenas/producto/3/promedio");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ promedio: 4.33, total: 3 });
  });

  it("200 devuelve promedio 0 y total 0 si no hay reseñas aprobadas", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));
    const res = await request(app).get("/api/resenas/producto/3/promedio");
    expect(res.body).toEqual({ promedio: 0, total: 0 });
  });

  it("solo promedia las reseñas aprobadas", async () => {
    const query = crearQuery({ data: [], error: null });
    supabase.from.mockReturnValue(query);

    await request(app).get("/api/resenas/producto/3/promedio");

    expect(query.eq).toHaveBeenCalledWith("estado", "aprobada");
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).get("/api/resenas/producto/3/promedio");
    expect(res.status).toBe(500);
  });
});

describe("POST /api/resenas (crear reseña)", () => {
  const cuerpo = (extra = {}) => ({
    producto_id: 3,
    calificacion: 5,
    comentario: "Un café delicioso",
    ...extra,
  });

  const usuarioOk = () => crearQuery({ data: { nombre_usuario: "Ana" }, error: null });

  it("401 si no se envía token", async () => {
    const res = await request(app).post("/api/resenas").send(cuerpo());
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Token requerido");
  });

  it("401 si el token es inválido", async () => {
    const res = await request(app)
      .post("/api/resenas")
      .set("Authorization", "Bearer token-malo")
      .send(cuerpo());
    expect(res.status).toBe(401);
  });

  it.each([
    ["producto_id", { producto_id: undefined }],
    ["calificacion", { calificacion: undefined }],
    ["comentario", { comentario: "" }],
  ])("400 si falta %s", async (_campo, extra) => {
    const res = await request(app).post("/api/resenas").set(auth).send(cuerpo(extra));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Faltan campos obligatorios");
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("400 si el comentario contiene una palabra no permitida", async () => {
    const res = await request(app)
      .post("/api/resenas")
      .set(auth)
      .send(cuerpo({ comentario: "Este café es una mierda" }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("La reseña contiene palabras no permitidas");
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("400 detecta palabras no permitidas con mayúsculas y tildes", async () => {
    const res = await request(app)
      .post("/api/resenas")
      .set(auth)
      .send(cuerpo({ comentario: "Qué CABRÓN de malo" }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("La reseña contiene palabras no permitidas");
  });

  it("no bloquea palabras normales que solo contienen una palabra prohibida", async () => {
    supabase.from.mockReturnValueOnce(usuarioOk()).mockReturnValueOnce(crearQuery({ error: null }));

    const res = await request(app)
      .post("/api/resenas")
      .set(auth)
      .send(cuerpo({ comentario: "Sin disputa, el mejor café" }));

    expect(res.status).toBe(201);
  });

  it("400 si el comentario solo tiene espacios", async () => {
    const res = await request(app)
      .post("/api/resenas")
      .set(auth)
      .send(cuerpo({ comentario: "     " }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("El comentario no puede estar vacío");
  });

  it("201 guarda la reseña en estado 'pendiente' con el nombre del usuario", async () => {
    const insercion = crearQuery({ error: null });
    supabase.from.mockReturnValueOnce(usuarioOk()).mockReturnValueOnce(insercion);

    const res = await request(app).post("/api/resenas").set(auth).send(cuerpo());

    expect(res.status).toBe(201);
    expect(res.body.message).toBe("Reseña enviada, esperando aprobación");
    expect(supabase.from).toHaveBeenNthCalledWith(2, "reseñas");
    expect(insercion.insert).toHaveBeenCalledWith({
      producto_id: 3,
      usuario_id: USUARIO_ID,
      nombre_usuario: "Ana",
      calificacion: 5,
      comentario: "Un café delicioso",
      estado: "pendiente",
    });
  });

  it("500 si falla la consulta del usuario", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).post("/api/resenas").set(auth).send(cuerpo());
    expect(res.status).toBe(500);
  });

  it("500 si falla el guardado de la reseña", async () => {
    supabase.from
      .mockReturnValueOnce(usuarioOk())
      .mockReturnValueOnce(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app).post("/api/resenas").set(auth).send(cuerpo());

    expect(res.status).toBe(500);
  });
});
