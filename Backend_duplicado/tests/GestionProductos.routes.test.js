// Ejecutar con: npx jest GestionProductos.routes.test.js --verbose
const SECRET = "secreto_de_prueba";
process.env.JWT_SECRET = SECRET;

const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { crearQuery } = require("./helpers/supabaseMock");

// Mock de Supabase (base de datos y Storage): nunca se toca el servicio real
jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
  storage: { from: jest.fn() },
}));
const supabase = require("../config/supabaseClient");
const productoRoutes = require("../routes/producto.routes");

const app = express();
app.use(express.json());
app.use("/api/productos", productoRoutes);

const auth = { Authorization: `Bearer ${jwt.sign({ id: 1 }, SECRET)}` };

const productoDB = {
  id: 1,
  nombre_producto: "Café Geisha",
  descripcion: "Café de origen",
  categoria: "Especial",
  precio: 40000,
  stock: 12,
  imagen: "geisha.jpg",
  estado: true,
  id_proveedor: null,
  calificacion_promedio: 4.5,
  total_resenas: 3,
};

const cuerpoValido = (extra = {}) => ({
  Nombre_producto: "  Café Nuevo  ",
  Descripcion: " Descripción ",
  Categoria: "Tostado",
  Precio: "25000",
  Stock: "10",
  imagen: "nuevo.jpg",
  ...extra,
});

beforeEach(() => {
  supabase.from.mockReset();
  supabase.storage.from.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/productos (listado completo para el administrador)", () => {
  it("200 devuelve los productos con los campos en el formato del frontend", async () => {
    supabase.from.mockReturnValue(
      crearQuery({ data: [{ ...productoDB, usuario: { nombre_usuario: "Luis", apellido: "Pérez" } }], error: null })
    );

    const res = await request(app).get("/api/productos");

    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      ID_Producto: 1,
      Nombre_producto: "Café Geisha",
      Descripcion: "Café de origen",
      Categoria: "Especial",
      Precio: 40000,
      Stock: 12,
      imagen: "geisha.jpg",
      Estado: true,
      Nombre_Proveedor: "Luis",
      Apellido_Proveedor: "Pérez",
    });
  });

  it("200 con lista vacía si no hay productos", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: null }));
    const res = await request(app).get("/api/productos");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).get("/api/productos");
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Error al obtener productos");
  });
});

describe("GET /api/productos/activos y /buscar/:texto", () => {
  it("/activos solo consulta los productos con estado verdadero", async () => {
    const query = crearQuery({ data: [productoDB], error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).get("/api/productos/activos");

    expect(res.status).toBe(200);
    expect(query.eq).toHaveBeenCalledWith("estado", true);
  });

  it("/buscar busca por nombre ignorando mayúsculas y espacios sobrantes", async () => {
    const query = crearQuery({ data: [productoDB], error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).get("/api/productos/buscar/%20geisha%20");

    expect(res.status).toBe(200);
    expect(query.ilike).toHaveBeenCalledWith("nombre_producto", "%geisha%");
  });
});

describe("GET /api/productos/:id", () => {
  it("200 devuelve el producto", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: productoDB, error: null }));
    const res = await request(app).get("/api/productos/1");
    expect(res.status).toBe(200);
    expect(res.body.Nombre_producto).toBe("Café Geisha");
  });

  it("404 si el producto no existe", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: null }));
    const res = await request(app).get("/api/productos/999");
    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Producto no encontrado");
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).get("/api/productos/1");
    expect(res.status).toBe(500);
  });
});

describe("POST /api/productos (crear producto)", () => {
  it.each([
    ["falta el nombre", { Nombre_producto: "   " }, "Nombre y categoría son obligatorios"],
    ["falta la categoría", { Categoria: "" }, "Nombre y categoría son obligatorios"],
    ["el precio es 0", { Precio: 0 }, "El precio debe ser mayor a 0"],
    ["el precio no es un número", { Precio: "abc" }, "El precio debe ser mayor a 0"],
    ["el stock es negativo", { Stock: -1 }, "El stock debe ser un entero mayor o igual a 0"],
    ["el stock es decimal", { Stock: 2.5 }, "El stock debe ser un entero mayor o igual a 0"],
  ])("400 si %s", async (_caso, extra, mensaje) => {
    const res = await request(app).post("/api/productos").send(cuerpoValido(extra));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(mensaje);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("201 crea el producto activo, limpia los textos y convierte precio y stock a número", async () => {
    const query = crearQuery({ data: { id: 77 }, error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).post("/api/productos").send(cuerpoValido());

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ message: "Producto creado correctamente", id: 77 });
    expect(query.insert).toHaveBeenCalledWith({
      nombre_producto: "Café Nuevo",
      descripcion: "Descripción",
      categoria: "Tostado",
      precio: 25000,
      stock: 10,
      imagen: "nuevo.jpg",
      estado: true,
      id_proveedor: null,
    });
  });

  it("500 si falla el guardado", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).post("/api/productos").send(cuerpoValido());
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Error al crear producto");
  });
});

describe("PUT /api/productos/:id (actualizar producto)", () => {
  it("400 si los datos no son válidos y no consulta la base de datos", async () => {
    const res = await request(app).put("/api/productos/1").send(cuerpoValido({ Precio: -5 }));
    expect(res.status).toBe(400);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("200 actualiza el producto indicado", async () => {
    const query = crearQuery({ data: [{ id: 1 }], error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).put("/api/productos/1").send(cuerpoValido());

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Producto actualizado correctamente");
    expect(query.update).toHaveBeenCalledWith(
      expect.objectContaining({ nombre_producto: "Café Nuevo", precio: 25000, stock: 10 })
    );
    expect(query.eq).toHaveBeenCalledWith("id", "1");
  });

  it("404 si el producto no existe", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));
    const res = await request(app).put("/api/productos/999").send(cuerpoValido());
    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Producto no encontrado");
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).put("/api/productos/1").send(cuerpoValido());
    expect(res.status).toBe(500);
  });
});

describe("PATCH /api/productos/:id/inhabilitar y /habilitar", () => {
  it("inhabilitar: 200 cambia el estado a falso", async () => {
    const query = crearQuery({ data: [{ id: 1 }], error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).patch("/api/productos/1/inhabilitar");

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Producto inhabilitado correctamente");
    expect(query.update).toHaveBeenCalledWith({ estado: false });
    expect(query.eq).toHaveBeenCalledWith("id", "1");
  });

  it("inhabilitar: 404 si el producto no existe", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));
    const res = await request(app).patch("/api/productos/999/inhabilitar");
    expect(res.status).toBe(404);
  });

  it("inhabilitar: 500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).patch("/api/productos/1/inhabilitar");
    expect(res.status).toBe(500);
  });

  it("habilitar: 200 cambia el estado a verdadero", async () => {
    const query = crearQuery({ data: [{ id: 1 }], error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).patch("/api/productos/1/habilitar");

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Producto habilitado correctamente");
    expect(query.update).toHaveBeenCalledWith({ estado: true });
  });

  it("habilitar: 404 si el producto no existe", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));
    const res = await request(app).patch("/api/productos/999/habilitar");
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/productos/:id", () => {
  it("200 elimina el producto", async () => {
    const query = crearQuery({ data: [{ id: 1 }], error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app).delete("/api/productos/1");

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Producto eliminado correctamente");
    expect(query.delete).toHaveBeenCalled();
  });

  it("404 si el producto no existe", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: [], error: null }));
    const res = await request(app).delete("/api/productos/999");
    expect(res.status).toBe(404);
  });

  it("500 si Supabase devuelve error", async () => {
    supabase.from.mockReturnValue(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await request(app).delete("/api/productos/1");
    expect(res.status).toBe(500);
  });
});

describe("POST /api/productos/imagen (subir imagen, solo administrador)", () => {
  const adminOk = () => crearQuery({ data: { id_rol: 2 }, error: null });
  const enviarImagen = (tipo = "image/png", cuerpo = Buffer.from("contenido-de-imagen")) =>
    request(app).post("/api/productos/imagen").set(auth).set("Content-Type", tipo).send(cuerpo);

  it("401 si no se envía token", async () => {
    const res = await request(app)
      .post("/api/productos/imagen")
      .set("Content-Type", "image/png")
      .send(Buffer.from("x"));
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Token requerido");
  });

  it("401 si el token es inválido", async () => {
    const res = await request(app)
      .post("/api/productos/imagen")
      .set("Authorization", "Bearer token-malo")
      .set("Content-Type", "image/png")
      .send(Buffer.from("x"));
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Token inválido");
  });

  it("403 si el usuario no es administrador", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: { id_rol: 1 }, error: null }));
    const res = await enviarImagen();
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("Solo un administrador puede subir imágenes");
  });

  it("500 si no se pueden verificar los permisos", async () => {
    supabase.from.mockReturnValueOnce(crearQuery({ data: null, error: { message: "fallo" } }));
    const res = await enviarImagen();
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("No se pudieron verificar los permisos");
  });

  it("400 si el archivo no es una imagen permitida", async () => {
    supabase.from.mockReturnValueOnce(adminOk());
    const res = await enviarImagen("text/plain", "no soy una imagen");
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Selecciona un archivo de imagen válido");
  });

  it("201 sube la imagen a Storage y devuelve su ruta y URL pública", async () => {
    supabase.from.mockReturnValueOnce(adminOk());
    const upload = jest.fn().mockResolvedValue({ error: null });
    const getPublicUrl = jest.fn().mockReturnValue({ data: { publicUrl: "https://storage.test/img.png" } });
    supabase.storage.from.mockReturnValue({ upload, getPublicUrl });

    const res = await enviarImagen("image/png");

    expect(res.status).toBe(201);
    expect(res.body.path).toMatch(/\.png$/);
    expect(res.body.url).toBe("https://storage.test/img.png");
    expect(supabase.storage.from).toHaveBeenCalledWith("productos");
    expect(upload).toHaveBeenCalledWith(
      res.body.path,
      expect.any(Buffer),
      expect.objectContaining({ contentType: "image/png", upsert: false })
    );
  });

  it("502 si Storage no puede guardar la imagen", async () => {
    supabase.from.mockReturnValueOnce(adminOk());
    supabase.storage.from.mockReturnValue({
      upload: jest.fn().mockResolvedValue({ error: { message: "fallo" } }),
      getPublicUrl: jest.fn(),
    });

    const res = await enviarImagen("image/jpeg");

    expect(res.status).toBe(502);
    expect(res.body.message).toBe("No se pudo guardar la imagen en Supabase Storage");
  });
});
