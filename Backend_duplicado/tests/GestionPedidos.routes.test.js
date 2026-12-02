// Ejecutar con: npx jest GestionPedidos.routes.test.js --verbose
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

beforeEach(() => {
  supabase.from.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

// ---------------------------------------------------------------
// Registrar compra: carrito -> pedido
// ---------------------------------------------------------------
describe("POST /api/pedidos (registrar compra)", () => {
  const itemsCarrito = (precio, cantidad) => [
    { id: 1, cantidad, producto: { id: 3, precio, nombre_producto: "Café Geisha" } },
  ];

  const pedidoCompleto = {
    detalle_pedido: [
      { cantidad: 1, precio_unitario: 40000, producto: { id: 3, nombre_producto: "Café Geisha", imagen: "g.jpg" } },
    ],
    usuario: {
      id: USUARIO_ID, nombre_usuario: "Ana", apellido: "Ruiz",
      correo: "ana@correo.com", documento: "123", telefono: "300",
    },
  };

  // Prepara las 5 consultas que hace la ruta, en orden
  const prepararCompra = ({ carrito, pedidoNuevo, detalle, vaciar, completo } = {}) => {
    const q = {
      carrito: crearQuery(carrito ?? { data: itemsCarrito(40000, 1), error: null }),
      pedido: crearQuery(pedidoNuevo ?? { data: { id: 55 }, error: null }),
      detalle: crearQuery(detalle ?? { error: null }),
      vaciar: crearQuery(vaciar ?? { error: null }),
      completo: crearQuery(completo ?? { data: pedidoCompleto, error: null }),
    };
    supabase.from
      .mockReturnValueOnce(q.carrito)
      .mockReturnValueOnce(q.pedido)
      .mockReturnValueOnce(q.detalle)
      .mockReturnValueOnce(q.vaciar)
      .mockReturnValueOnce(q.completo);
    return q;
  };

  it("401 si no se envía token", async () => {
    const res = await request(app).post("/api/pedidos").send({});
    expect(res.status).toBe(401);
  });

  it("400 si el carrito está vacío", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: [], error: null }));

    const res = await request(app).post("/api/pedidos").set(auth).send({});

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("El carrito está vacío");
  });

  it("200 registra el pedido y cobra $5.000 de envío si el subtotal es menor a $50.000", async () => {
    const q = prepararCompra();

    const res = await request(app)
      .post("/api/pedidos")
      .set(auth)
      .send({ direccion: "Calle 1 # 2-3", metodoPago: "Tarjeta" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Compra registrada exitosamente");
    expect(res.body.ID_Pedido).toBe(55);
    expect(res.body.pedido).toMatchObject({ subtotal: 40000, envio: 5000, total: 45000 });
    expect(q.pedido.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id_usuario: USUARIO_ID,
        subtotal: 40000,
        envio: 5000,
        total: 45000,
        estado: "Pendiente",
        direccion: "Calle 1 # 2-3",
        metodo_pago: "Tarjeta",
      })
    );
  });

  it("el envío es gratis cuando el subtotal es de $50.000 o más", async () => {
    const q = prepararCompra({ carrito: { data: itemsCarrito(25000, 2), error: null } });

    const res = await request(app).post("/api/pedidos").set(auth).send({});

    expect(res.status).toBe(200);
    expect(res.body.pedido).toMatchObject({ subtotal: 50000, envio: 0, total: 50000 });
    expect(q.pedido.insert).toHaveBeenCalledWith(expect.objectContaining({ envio: 0 }));
  });

  it("usa 'Efectivo' y 'No especificada' cuando no se envían método de pago ni dirección", async () => {
    const q = prepararCompra();

    await request(app).post("/api/pedidos").set(auth).send({});

    expect(q.pedido.insert).toHaveBeenCalledWith(
      expect.objectContaining({ metodo_pago: "Efectivo", direccion: "No especificada" })
    );
  });

  it("la fecha límite de pago es 2 días después de la fecha del pedido", async () => {
    const q = prepararCompra();

    await request(app).post("/api/pedidos").set(auth).send({});

    const { fecha, fecha_limite } = q.pedido.insert.mock.calls[0][0];
    const dosDias = 2 * 24 * 60 * 60 * 1000;
    expect(new Date(fecha_limite) - new Date(fecha)).toBe(dosDias);
  });

  it("guarda el detalle del pedido con el precio unitario y la cantidad del carrito", async () => {
    const q = prepararCompra({ carrito: { data: itemsCarrito(20000, 3), error: null } });

    await request(app).post("/api/pedidos").set(auth).send({});

    expect(supabase.from).toHaveBeenNthCalledWith(3, "detalle_pedido");
    expect(q.detalle.insert).toHaveBeenCalledWith([
      { id_pedido: 55, id_producto: 3, cantidad: 3, precio_unitario: 20000 },
    ]);
  });

  it("vacía el carrito del usuario después de crear el pedido", async () => {
    const q = prepararCompra();

    await request(app).post("/api/pedidos").set(auth).send({});

    expect(supabase.from).toHaveBeenNthCalledWith(4, "carrito");
    expect(q.vaciar.delete).toHaveBeenCalled();
    expect(q.vaciar.eq).toHaveBeenCalledWith("id_usuario", USUARIO_ID);
  });

  it("también funciona en la ruta /api/pedidos/registrar", async () => {
    prepararCompra();

    const res = await request(app).post("/api/pedidos/registrar").set(auth).send({});

    expect(res.status).toBe(200);
    expect(res.body.ID_Pedido).toBe(55);
  });

  it("500 si falla la consulta del carrito", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).post("/api/pedidos").set(auth).send({});
    expect(res.status).toBe(500);
  });

  it("500 si falla la creación del pedido", async () => {
    prepararCompra({ pedidoNuevo: { data: null, error: { message: "fallo" } } });
    const res = await request(app).post("/api/pedidos").set(auth).send({});
    expect(res.status).toBe(500);
  });

  it("500 si falla el guardado del detalle", async () => {
    prepararCompra({ detalle: { error: { message: "fallo" } } });
    const res = await request(app).post("/api/pedidos").set(auth).send({});
    expect(res.status).toBe(500);
  });

  it("500 si falla el vaciado del carrito", async () => {
    prepararCompra({ vaciar: { error: { message: "fallo" } } });
    const res = await request(app).post("/api/pedidos").set(auth).send({});
    expect(res.status).toBe(500);
  });
});

// ---------------------------------------------------------------
// Rutas del administrador
// ---------------------------------------------------------------
const adminOk = () => crearQuery({ data: { id_rol: 2 }, error: null });
const usuarioNormal = () => crearQuery({ data: { id_rol: 1 }, error: null });

describe("GET /api/pedidos/admin/todos", () => {
  const filaAdmin = {
    id: 1,
    fecha: "2026-11-20T10:00:00.000Z",
    total: 45000,
    estado: "Pendiente",
    fecha_limite: "2026-11-22T10:00:00.000Z",
    usuario: { nombre_usuario: "Ana", apellido: "Ruiz", correo: "ana@correo.com", telefono: "300" },
    detalle_pedido: [{ id: 1 }, { id: 2 }],
  };

  it("401 si no se envía token", async () => {
    const res = await request(app).get("/api/pedidos/admin/todos");
    expect(res.status).toBe(401);
  });

  it("403 si el usuario no es administrador", async () => {
    supabase.from.mockReturnValueOnce(usuarioNormal());
    const res = await request(app).get("/api/pedidos/admin/todos").set(auth);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("No tienes permisos");
  });

  it("403 si el usuario del token ya no existe", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: null }));
    const res = await request(app).get("/api/pedidos/admin/todos").set(auth);
    expect(res.status).toBe(403);
  });

  it("500 si falla la verificación del rol", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).get("/api/pedidos/admin/todos").set(auth);
    expect(res.status).toBe(500);
  });

  it("200 el administrador recibe todos los pedidos con los datos del cliente", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ data: [filaAdmin], error: null }));

    const res = await request(app).get("/api/pedidos/admin/todos").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        ID_Pedido: 1,
        Nombre_usuario: "Ana",
        Apellido: "Ruiz",
        Correo: "ana@correo.com",
        Telefono: "300",
        Fecha: "2026-11-20T10:00:00.000Z",
        CantidadProductos: 2,
        Total: 45000,
        Estado: "Pendiente",
        Fecha_Limite: "2026-11-22T10:00:00.000Z",
      },
    ]);
  });

  it("ordena los pedidos del más reciente al más antiguo", async () => {
    const listado = crearQuery({ data: [], error: null });
    supabase.from.mockReturnValueOnce(adminOk()).mockReturnValueOnce(listado);

    await request(app).get("/api/pedidos/admin/todos").set(auth);

    expect(listado.order).toHaveBeenCalledWith("fecha", { ascending: false });
  });

  it("500 si falla la consulta de pedidos", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).get("/api/pedidos/admin/todos").set(auth);

    expect(res.status).toBe(500);
  });
});

describe("GET /api/pedidos/admin/detalle/:pedidoId", () => {
  it("403 si el usuario no es administrador", async () => {
    supabase.from.mockReturnValueOnce(usuarioNormal());
    const res = await request(app).get("/api/pedidos/admin/detalle/1").set(auth);
    expect(res.status).toBe(403);
  });

  it("200 devuelve la lista plana de productos del pedido", async () => {
    const detalle = crearQuery({
      data: [
        {
          cantidad: 2,
          precio_unitario: 20000,
          producto: { nombre_producto: "Café Geisha", descripcion: "De origen", imagen: "g.jpg" },
        },
      ],
      error: null,
    });
    supabase.from.mockReturnValueOnce(adminOk()).mockReturnValueOnce(detalle);

    const res = await request(app).get("/api/pedidos/admin/detalle/1").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        Nombre_producto: "Café Geisha",
        Descripcion: "De origen",
        imagen: "g.jpg",
        Cantidad: 2,
        PrecioUnitario: 20000,
      },
    ]);
    expect(detalle.eq).toHaveBeenCalledWith("id_pedido", "1");
  });

  it("500 si falla la consulta del detalle", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));

    const res = await request(app).get("/api/pedidos/admin/detalle/1").set(auth);

    expect(res.status).toBe(500);
  });
});

describe("PATCH /api/pedidos/admin/estado/:pedidoId", () => {
  it("401 si no se envía token", async () => {
    const res = await request(app).patch("/api/pedidos/admin/estado/1").send({ estado: "Entregado" });
    expect(res.status).toBe(401);
  });

  it("403 si el usuario no es administrador y no modifica el pedido", async () => {
    supabase.from.mockReturnValueOnce(usuarioNormal());

    const res = await request(app)
      .patch("/api/pedidos/admin/estado/1")
      .set(auth)
      .send({ estado: "Entregado" });

    expect(res.status).toBe(403);
    expect(supabase.from).toHaveBeenCalledTimes(1); // solo la verificación del rol
  });

  it("200 el administrador cambia el estado del pedido", async () => {
    const actualizacion = crearQuery({ error: null });
    supabase.from.mockReturnValueOnce(adminOk()).mockReturnValueOnce(actualizacion);

    const res = await request(app)
      .patch("/api/pedidos/admin/estado/1")
      .set(auth)
      .send({ estado: "Entregado" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Estado actualizado correctamente");
    expect(supabase.from).toHaveBeenNthCalledWith(2, "pedido");
    expect(actualizacion.update).toHaveBeenCalledWith({ estado: "Entregado" });
    expect(actualizacion.eq).toHaveBeenCalledWith("id", "1");
  });

  it("500 si falla la actualización", async () => {
    supabase.from
      .mockReturnValueOnce(adminOk())
      .mockReturnValueOnce(crearQuery({ error: { message: "fallo" } }));

    const res = await request(app)
      .patch("/api/pedidos/admin/estado/1")
      .set(auth)
      .send({ estado: "Cancelado" });

    expect(res.status).toBe(500);
  });
});
