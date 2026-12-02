// Ejecutar con: npx jest AprobacionResenas.routes.test.js --verbose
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

const auth = { Authorization: `Bearer ${jwt.sign({ id: 1 }, SECRET)}` };

const adminOk = () => crearQuery({ data: { id_rol: 2 }, error: null });
const usuarioNormal = () => crearQuery({ data: { id_rol: 1 }, error: null });

beforeEach(() => {
  supabase.from.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/resenas/admin (listado para el administrador)", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).get("/api/resenas/admin");
    expect(res.status).toBe(401);
  });

  it("403 si el usuario no es administrador", async () => {
    supabase.from.mockReturnValueOnce(usuarioNormal());
    const res = await request(app).get("/api/resenas/admin").set(auth);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("No tienes permisos");
  });

  it("403 si el usuario del token no existe", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: null }));
    const res = await request(app).get("/api/resenas/admin").set(auth);
    expect(res.status).toBe(403);
  });

  it("500 si falla la verificación del rol", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).get("/api/resenas/admin").set(auth);
    expect(res.status).toBe(500);
  });

  it("200 el administrador recibe todas las reseñas con el nombre del producto", async () => {
    const listado = crearQuery({
      data: [
        { id: 1, estado: "pendiente", comentario: "Bueno", producto: { nombre_producto: "Café Geisha" } },
        { id: 2, estado: "aprobada", comentario: "Excelente", producto: { nombre_producto: "Café Bourbon" } },
      ],
      error: null,
    });
    supabase.from.mockReturnValueOnce(adminOk()).mockReturnValueOnce(listado);

    const res = await request(app).get("/api/resenas/admin").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({ id: 1, estado: "pendiente", producto_nombre: "Café Geisha" });
    expect(res.body[0].producto).toBeUndefined();
    expect(listado.order).toHaveBeenCalledWith("fecha", { ascending: false });
  });

  it("500 si falla la consulta de reseñas", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).get("/api/resenas/admin").set(auth);

    expect(res.status).toBe(500);
  });
});

describe("PATCH /api/resenas/admin/:id (aprobar o rechazar)", () => {
  // Prepara las consultas de la ruta, en orden:
  // 1 rol -> 2 buscar reseña -> 3 actualizar estado -> 4 reseñas aprobadas -> 5 actualizar producto
  const prepararAprobacion = ({ aprobadas = [{ calificacion: 5 }, { calificacion: 4 }] } = {}) => {
    const q = {
      rol: adminOk(),
      buscar: crearQuery({ data: { producto_id: 3 }, error: null }),
      actualizar: crearQuery({ error: null }),
      aprobadas: crearQuery({ data: aprobadas, error: null }),
      producto: crearQuery({ error: null }),
    };
    supabase.from
      .mockReturnValueOnce(q.rol)
      .mockReturnValueOnce(q.buscar)
      .mockReturnValueOnce(q.actualizar)
      .mockReturnValueOnce(q.aprobadas)
      .mockReturnValueOnce(q.producto);
    return q;
  };

  it("401 si no se envía token", async () => {
    const res = await request(app).patch("/api/resenas/admin/1").send({ estado: "aprobada" });
    expect(res.status).toBe(401);
  });

  it("403 si el usuario no es administrador y no modifica la reseña", async () => {
    supabase.from.mockReturnValueOnce(usuarioNormal());

    const res = await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "aprobada" });

    expect(res.status).toBe(403);
    expect(supabase.from).toHaveBeenCalledTimes(1);
  });

  it("500 si falla la verificación del rol", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "aprobada" });
    expect(res.status).toBe(500);
  });

  it("404 si la reseña no existe", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ data: null, error: null }));

    const res = await request(app).patch("/api/resenas/admin/99").set(auth).send({ estado: "aprobada" });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Reseña no encontrada");
  });

  it("200 aprueba la reseña y guarda el estado 'aprobada'", async () => {
    const q = prepararAprobacion();

    const res = await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "aprobada" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Reseña actualizada correctamente");
    expect(q.actualizar.update).toHaveBeenCalledWith({ estado: "aprobada" });
    expect(q.actualizar.eq).toHaveBeenCalledWith("id", "1");
  });

  it("200 rechaza la reseña y guarda el estado 'rechazada'", async () => {
    const q = prepararAprobacion();

    const res = await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "rechazada" });

    expect(res.status).toBe(200);
    expect(q.actualizar.update).toHaveBeenCalledWith({ estado: "rechazada" });
  });

  it("recalcula la calificación del producto con las reseñas aprobadas", async () => {
    const q = prepararAprobacion({ aprobadas: [{ calificacion: 5 }, { calificacion: 4 }] });

    await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "aprobada" });

    expect(q.aprobadas.eq).toHaveBeenCalledWith("producto_id", 3);
    expect(q.aprobadas.eq).toHaveBeenCalledWith("estado", "aprobada");
    expect(supabase.from).toHaveBeenNthCalledWith(5, "producto");
    expect(q.producto.update).toHaveBeenCalledWith({ calificacion_promedio: 4.5, total_resenas: 2 });
    expect(q.producto.eq).toHaveBeenCalledWith("id", 3);
  });

  it("deja el promedio en 0 si el producto se queda sin reseñas aprobadas", async () => {
    const q = prepararAprobacion({ aprobadas: [] });

    await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "rechazada" });

    expect(q.producto.update).toHaveBeenCalledWith({ calificacion_promedio: 0, total_resenas: 0 });
  });

  it("500 si falla la consulta de la reseña", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "aprobada" });

    expect(res.status).toBe(500);
  });

  it("500 si falla la actualización del estado y no recalcula el promedio", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ data: { producto_id: 3 }, error: null }))
      .mockReturnValueOnce(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app).patch("/api/resenas/admin/1").set(auth).send({ estado: "aprobada" });

    expect(res.status).toBe(500);
    expect(supabase.from).toHaveBeenCalledTimes(3);
  });
});
