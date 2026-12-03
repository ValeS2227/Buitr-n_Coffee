// Ejecutar con: npx jest Carrito.routes.test.js --verbose
const SECRET = "secreto_de_prueba";
process.env.JWT_SECRET = SECRET; // debe ir ANTES de requerir las rutas

const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { crearQuery } = require("./helpers/supabaseMock");

// Mock de Supabase: nunca se toca la base de datos real
jest.mock("../config/supabaseClient", () => ({ from: jest.fn() }));
const supabase = require("../config/supabaseClient");
const carritoRoutes = require("../routes/carrito.routes");

const app = express();
app.use(express.json());
app.use("/api/carrito", carritoRoutes);

const USUARIO_ID = 7;
const token = jwt.sign({ id: USUARIO_ID }, SECRET);
const auth = { Authorization: `Bearer ${token}` };

const filaCarrito = {
  id: 10,
  cantidad: 2,
  producto: {
    id: 1,
    nombre_producto: "Café Geisha",
    precio: 25000,
    imagen: "geisha.jpg",
    descripcion: "Café de origen",
  },
};

beforeEach(() => {
  supabase.from.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/carrito", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).get("/api/carrito");
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Token requerido");
  });

  it("401 si el token es inválido", async () => {
    const res = await request(app).get("/api/carrito").set("Authorization", "Bearer token-malo");
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Token inválido");
  });

  it("200 devuelve los items aplanados y calcula el total", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [filaCarrito], error: null }));

    const res = await request(app).get("/api/carrito").set(auth);

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      {
        ID_Carrito: 10,
        Cantidad: 2,
        ID_Producto: 1,
        Nombre_producto: "Café Geisha",
        Precio: 25000,
        imagen: "geisha.jpg",
        Descripcion: "Café de origen",
      },
    ]);
    expect(res.body.total).toBe(50000);
  });

  it("200 con carrito vacío devuelve total 0", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));

    const res = await request(app).get("/api/carrito").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], total: 0 });
  });

  it("consulta solo el carrito del usuario del token", async () => {
    const query = crearQuery({ data: [], error: null });
    supabase.from.mockReturnValue(query);

    await request(app).get("/api/carrito").set(auth);

    expect(supabase.from).toHaveBeenCalledWith("carrito");
    expect(query.eq).toHaveBeenCalledWith("id_usuario", USUARIO_ID);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).get("/api/carrito").set(auth);

    expect(res.status).toBe(500);
  });
});

describe("POST /api/carrito/agregar", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).post("/api/carrito/agregar").send({ productoId: 1 });
    expect(res.status).toBe(401);
  });

  it("400 si falta el ID del producto", async () => {
    const res = await request(app).post("/api/carrito/agregar").set(auth).send({ cantidad: 1 });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("ID de producto requerido");
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("200 inserta el producto nuevo con la cantidad indicada", async () => {
    const consulta = crearQuery({ data: null, error: null }); // no existe aún
    const insercion = crearQuery({ error: null });
    supabase.from.mockReturnValueOnce(consulta).mockReturnValueOnce(insercion);

    const res = await request(app)
      .post("/api/carrito/agregar")
      .set(auth)
      .send({ productoId: 5, cantidad: 3 });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Producto agregado al carrito");
    expect(insercion.insert).toHaveBeenCalledWith({
      id_usuario: USUARIO_ID,
      id_producto: 5,
      cantidad: 3,
    });
  });

  it("usa cantidad 1 por defecto cuando no se envía", async () => {
    const insercion = crearQuery({ error: null });
    supabase.from
      .mockReturnValueOnce(crearQuery({ data: null, error: null }))
      .mockReturnValueOnce(insercion);

    await request(app).post("/api/carrito/agregar").set(auth).send({ productoId: 5 });

    expect(insercion.insert).toHaveBeenCalledWith({
      id_usuario: USUARIO_ID,
      id_producto: 5,
      cantidad: 1,
    });
  });

  it("200 suma la cantidad si el producto ya estaba en el carrito", async () => {
    const actualizacion = crearQuery({ error: null });
    supabase.from
      .mockReturnValueOnce(crearQuery({ data: { id: 15, cantidad: 2 }, error: null }))
      .mockReturnValueOnce(actualizacion);

    const res = await request(app)
      .post("/api/carrito/agregar")
      .set(auth)
      .send({ productoId: 5, cantidad: 3 });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Cantidad actualizada");
    expect(actualizacion.update).toHaveBeenCalledWith({ cantidad: 5 }); // 2 + 3
    expect(actualizacion.eq).toHaveBeenCalledWith("id", 15);
  });

  it("500 si falla la consulta del producto en el carrito", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).post("/api/carrito/agregar").set(auth).send({ productoId: 5 });

    expect(res.status).toBe(500);
  });

  it("500 si falla la inserción", async () => {
    supabase.from
      .mockReturnValueOnce(crearQuery({ data: null, error: null }))
      .mockReturnValueOnce(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app).post("/api/carrito/agregar").set(auth).send({ productoId: 5 });

    expect(res.status).toBe(500);
  });

  it("500 si falla la actualización de la cantidad", async () => {
    supabase.from
      .mockReturnValueOnce(crearQuery({ data: { id: 15, cantidad: 1 }, error: null }))
      .mockReturnValueOnce(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app).post("/api/carrito/agregar").set(auth).send({ productoId: 5 });

    expect(res.status).toBe(500);
  });
});

describe("PUT /api/carrito/actualizar/:itemId", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).put("/api/carrito/actualizar/10").send({ cantidad: 2 });
    expect(res.status).toBe(401);
  });

  it("400 si la cantidad es menor a 1", async () => {
    const res = await request(app)
      .put("/api/carrito/actualizar/10")
      .set(auth)
      .send({ cantidad: 0 });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("La cantidad debe ser al menos 1");
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("200 actualiza la cantidad solo del item del usuario", async () => {
    const query = crearQuery({ error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app)
      .put("/api/carrito/actualizar/10")
      .set(auth)
      .send({ cantidad: 5 });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Cantidad actualizada");
    expect(query.update).toHaveBeenCalledWith({ cantidad: 5 });
    expect(query.eq).toHaveBeenCalledWith("id", "10");
    expect(query.eq).toHaveBeenCalledWith("id_usuario", USUARIO_ID);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app)
      .put("/api/carrito/actualizar/10")
      .set(auth)
      .send({ cantidad: 2 });

    expect(res.status).toBe(500);
  });
});

describe("DELETE /api/carrito/eliminar/:itemId", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).delete("/api/carrito/eliminar/10");
    expect(res.status).toBe(401);
  });

  it("200 elimina solo el item del usuario autenticado", async () => {
    const query = crearQuery({ error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).delete("/api/carrito/eliminar/10").set(auth);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Producto eliminado del carrito");
    expect(query.delete).toHaveBeenCalled();
    expect(query.eq).toHaveBeenCalledWith("id", "10");
    expect(query.eq).toHaveBeenCalledWith("id_usuario", USUARIO_ID);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app).delete("/api/carrito/eliminar/10").set(auth);

    expect(res.status).toBe(500);
  });
});

describe("DELETE /api/carrito/vaciar", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).delete("/api/carrito/vaciar");
    expect(res.status).toBe(401);
  });

  it("200 vacía todo el carrito del usuario", async () => {
    const query = crearQuery({ error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).delete("/api/carrito/vaciar").set(auth);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Carrito vaciado");
    expect(query.eq).toHaveBeenCalledWith("id_usuario", USUARIO_ID);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app).delete("/api/carrito/vaciar").set(auth);

    expect(res.status).toBe(500);
  });
});
