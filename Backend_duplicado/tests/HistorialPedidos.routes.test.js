// Ejecutar con: npx jest HistorialPedidos.routes.test.js --verbose
const SECRET = "secreto_de_prueba";
process.env.JWT_SECRET = SECRET;

const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { crearQuery } = require("./helpers/supabaseMock");

jest.mock("../config/supabaseClient", () => ({ from: jest.fn() }));
const supabase = require("../config/supabaseClient");
const pedidoRoutes = require("../routes/pedido.routes");

const app = express();
app.use(express.json());
app.use("/api/pedidos", pedidoRoutes);

const USUARIO_ID = 7;
const auth = { Authorization: `Bearer ${jwt.sign({ id: USUARIO_ID }, SECRET)}` };

const pedidoDB = {
  id: 12,
  fecha: "2026-11-20T10:00:00.000Z",
  subtotal: 40000,
  envio: 5000,
  total: 45000,
  estado: "Pendiente",
  direccion: "Calle 10 # 5-20",
  metodo_pago: "Efectivo",
  detalle_pedido: [
    { id: 1, producto: { nombre_producto: "Café Geisha" } },
    { id: 2, producto: { nombre_producto: "Café Bourbon" } },
  ],
};

beforeEach(() => {
  supabase.from.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/pedidos/historial", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).get("/api/pedidos/historial");
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Token requerido");
  });

  it("401 si el token es inválido", async () => {
    const res = await request(app)
      .get("/api/pedidos/historial")
      .set("Authorization", "Bearer token-malo");
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Token inválido");
  });

  it("200 devuelve los pedidos con el formato que espera el frontend", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [pedidoDB], error: null }));

    const res = await request(app).get("/api/pedidos/historial").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        ID_Pedido: 12,
        Fecha: "2026-11-20T10:00:00.000Z",
        Subtotal: 40000,
        Envio: 5000,
        Total: 45000,
        Estado: "Pendiente",
        Direccion: "Calle 10 # 5-20",
        MetodoPago: "Efectivo",
        CantidadProductos: 2,
        ProductosLista: ["Café Geisha", "Café Bourbon"],
      },
    ]);
  });

  it("filtra por el usuario del token y ordena del más reciente al más antiguo", async () => {
    const query = crearQuery({ data: [], error: null });
    supabase.from.mockReturnValue(query);

    await request(app).get("/api/pedidos/historial").set(auth);

    expect(supabase.from).toHaveBeenCalledWith("pedido");
    expect(query.eq).toHaveBeenCalledWith("id_usuario", USUARIO_ID);
    expect(query.order).toHaveBeenCalledWith("fecha", { ascending: false });
  });

  it("200 con lista vacía si el usuario no tiene compras", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));

    const res = await request(app).get("/api/pedidos/historial").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).get("/api/pedidos/historial").set(auth);

    expect(res.status).toBe(500);
  });
});

describe("GET /api/pedidos/detalle/:pedidoId", () => {
  const detalleDB = {
    id: 12,
    fecha: "2026-11-20T10:00:00.000Z",
    subtotal: 40000,
    envio: 5000,
    total: 45000,
    estado: "Entregado",
    direccion: "Calle 10 # 5-20",
    metodo_pago: "Tarjeta",
    detalle_pedido: [
      {
        cantidad: 2,
        precio_unitario: 20000,
        producto: { id: 1, nombre_producto: "Café Geisha", imagen: "geisha.jpg", descripcion: "Café de origen" },
      },
    ],
  };

  it("401 si no se envía token", async () => {
    const res = await request(app).get("/api/pedidos/detalle/12");
    expect(res.status).toBe(401);
  });

  it("200 devuelve el pedido con la lista de productos", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: detalleDB, error: null }));

    const res = await request(app).get("/api/pedidos/detalle/12").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ID_Pedido: 12,
      Subtotal: 40000,
      Envio: 5000,
      Total: 45000,
      Estado: "Entregado",
      MetodoPago: "Tarjeta",
    });
    expect(res.body.items).toEqual([
      {
        ID_Producto: 1,
        Nombre_producto: "Café Geisha",
        Cantidad: 2,
        PrecioUnitario: 20000,
        imagen: "geisha.jpg",
        Descripcion: "Café de origen",
      },
    ]);
  });

  it("busca el pedido por id y por el usuario del token (no ve pedidos ajenos)", async () => {
    const query = crearQuery({ data: detalleDB, error: null });
    supabase.from.mockReturnValue(query);

    await request(app).get("/api/pedidos/detalle/12").set(auth);

    expect(query.eq).toHaveBeenCalledWith("id", "12");
    expect(query.eq).toHaveBeenCalledWith("id_usuario", USUARIO_ID);
  });

  it("404 si el pedido no existe o es de otro usuario", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: null }));

    const res = await request(app).get("/api/pedidos/detalle/999").set(auth);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Pedido no encontrado");
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).get("/api/pedidos/detalle/12").set(auth);

    expect(res.status).toBe(500);
  });
});
