const request = require("supertest");
const express = require("express");
const carritoRoutes = require("../routes/carrito.routes");
const jwt = require("jsonwebtoken");

jest.mock("../config/supabaseClient");
const supabase = require("../config/supabaseClient");

const SECRET = process.env.JWT_SECRET || "secreto123";

const app = express();
app.use(express.json());
app.use("/api/carrito", carritoRoutes);

// Token de prueba válido
const tokenValido = jwt.sign({ id: 1 }, SECRET, { expiresIn: "1h" });
const authHeader = { Authorization: `Bearer ${tokenValido}` };

describe("🛒 Rutas de Carrito de Compras", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("GET /api/carrito", () => {
    it("❌ debe rechazar acceso sin token", async () => {
      const res = await request(app).get("/api/carrito");
      expect(res.statusCode).toBe(401);
      expect(res.body.message).toBe("Token requerido");
    });

    it("✅ debe devolver los items del carrito con total", async () => {
      const mockCarrito = [
        {
          id: 10,
          cantidad: 2,
          producto: {
            id: 1,
            nombre_producto: "Café Especial",
            precio: 25000,
            imagen: "cafe.jpg",
            descripcion: "Café premium",
          },
        },
      ];

      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((cb) => cb({ data: mockCarrito, error: null })),
      });

      const res = await request(app)
        .get("/api/carrito")
        .set(authHeader);

      expect(res.statusCode).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.total).toBe(50000); // 2 × 25000
      expect(res.body.items[0].Nombre_producto).toBe("Café Especial");
    });

    it("✅ debe devolver carrito vacío sin errores", async () => {
      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((cb) => cb({ data: [], error: null })),
      });

      const res = await request(app)
        .get("/api/carrito")
        .set(authHeader);

      expect(res.statusCode).toBe(200);
      expect(res.body.items).toHaveLength(0);
      expect(res.body.total).toBe(0);
    });
  });

  describe("POST /api/carrito/agregar", () => {
    it("❌ debe rechazar sin ID de producto", async () => {
      const res = await request(app)
        .post("/api/carrito/agregar")
        .set(authHeader)
        .send({ cantidad: 1 });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe("ID de producto requerido");
    });

    it("✅ debe agregar nuevo producto al carrito", async () => {
      supabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      }).mockReturnValueOnce({
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await request(app)
        .post("/api/carrito/agregar")
        .set(authHeader)
        .send({ productoId: 5, cantidad: 2 });

      expect(res.statusCode).toBe(200);
      expect(res.body.message).toBe("Producto agregado al carrito");
    });

    it("✅ debe aumentar cantidad si el producto ya existe", async () => {
      supabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { id: 15, cantidad: 2 },
          error: null,
        }),
      }).mockReturnValueOnce({
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await request(app)
        .post("/api/carrito/agregar")
        .set(authHeader)
        .send({ productoId: 5, cantidad: 3 });

      expect(res.statusCode).toBe(200);
      expect(res.body.message).toBe("Cantidad actualizada");
    });
  });

  describe("PUT /api/carrito/actualizar/:itemId", () => {
    it("❌ debe rechazar cantidad menor a 1", async () => {
      const res = await request(app)
        .put("/api/carrito/actualizar/10")
        .set(authHeader)
        .send({ cantidad: 0 });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe("La cantidad debe ser al menos 1");
    });

    it("✅ debe actualizar la cantidad del producto", async () => {
      supabase.from.mockReturnValue({
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await request(app)
        .put("/api/carrito/actualizar/10")
        .set(authHeader)
        .send({ cantidad: 5 });

      expect(res.statusCode).toBe(200);
      expect(res.body.message).toBe("Cantidad actualizada");
    });
  });

  describe("DELETE endpoints", () => {
    it("✅ debe eliminar un producto del carrito", async () => {
      supabase.from.mockReturnValue({
        delete: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await request(app)
        .delete("/api/carrito/eliminar/10")
        .set(authHeader);

      expect(res.statusCode).toBe(200);
      expect(res.body.message).toBe("Producto eliminado del carrito");
    });

    it("✅ debe vaciar todo el carrito del usuario", async () => {
      supabase.from.mockReturnValue({
        delete: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await request(app)
        .delete("/api/carrito/vaciar")
        .set(authHeader);

      expect(res.statusCode).toBe(200);
      expect(res.body.message).toBe("Carrito vaciado");
    });
  });
});
