const request = require("supertest");
const express = require("express");
const resenasRoutes = require("../routes/resenas.routes");
const jwt = require("jsonwebtoken");

jest.mock("../config/supabaseClient");
const supabase = require("../config/supabaseClient");

const SECRET = process.env.JWT_SECRET || "secreto123";

const app = express();
app.use(express.json());
app.use("/api/resenas", resenasRoutes);

const tokenUsuario = jwt.sign({ id: 1 }, SECRET, { expiresIn: "1h" });
const tokenAdmin = jwt.sign({ id: 2 }, SECRET, { expiresIn: "1h" });

describe("⭐ Rutas de Reseñas y Calificaciones", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("GET /api/resenas/producto/:productoId", () => {
    it("✅ debe devolver solo reseñas aprobadas de un producto", async () => {
      const mockReseñas = [
        {
          id: 1,
          calificacion: 5,
          comentario: "¡Excelente café!",
          estado: "aprobada",
          fecha: new Date().toISOString(),
          usuario: { nombre_usuario: "Juan Pérez" },
        },
      ];

      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((cb) => cb({ data: mockReseñas, error: null })),
      });

      const res = await request(app).get("/api/resenas/producto/1");
      expect(res.statusCode).toBe(200);
      expect(res.body[0].Nombre_usuario).toBe("Juan Pérez");
      expect(res.body[0].usuario).toBeUndefined();
    });
  });

  describe("GET /api/resenas/producto/:productoId/promedio", () => {
    it("✅ debe calcular promedio y total de reseñas", async () => {
      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((cb) => cb({
          data: [{ calificacion: 5 }, { calificacion: 4 }, { calificacion: 5 }],
          error: null,
        })),
      });

      const res = await request(app).get("/api/resenas/producto/1/promedio");
      expect(res.statusCode).toBe(200);
      expect(res.body.total).toBe(3);
      expect(res.body.promedio).toBeCloseTo(4.67);
    });

    it("✅ debe devolver 0 si no hay reseñas", async () => {
      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((cb) => cb({ data: [], error: null })),
      });

      const res = await request(app).get("/api/resenas/producto/99/promedio");
      expect(res.statusCode).toBe(200);
      expect(res.body.promedio).toBe(0);
      expect(res.body.total).toBe(0);
    });
  });

  describe("POST /api/resenas", () => {
    it("❌ debe rechazar sin campos obligatorios", async () => {
      const res = await request(app)
        .post("/api/resenas")
        .set("Authorization", `Bearer ${tokenUsuario}`)
        .send({ producto_id: 1 });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe("Faltan campos obligatorios");
    });

    it("❌ debe rechazar comentario con palabras prohibidas", async () => {
      const res = await request(app)
        .post("/api/resenas")
        .set("Authorization", `Bearer ${tokenUsuario}`)
        .send({
          producto_id: 1,
          calificacion: 3,
          comentario: "¡Este producto es una mierda!",
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toContain("palabras no permitidas");
    });

    it("❌ debe rechazar comentario vacío", async () => {
      const res = await request(app)
        .post("/api/resenas")
        .set("Authorization", `Bearer ${tokenUsuario}`)
        .send({
          producto_id: 1,
          calificacion: 4,
          comentario: "   ",
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe("El comentario no puede estar vacío");
    });

    it("✅ debe crear reseña con estado pendiente", async () => {
      supabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { nombre_usuario: "María López" },
          error: null,
        }),
      }).mockReturnValueOnce({
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await request(app)
        .post("/api/resenas")
        .set("Authorization", `Bearer ${tokenUsuario}`)
        .send({
          producto_id: 1,
          calificacion: 5,
          comentario: "¡Excelente producto, lo recomiendo!",
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.message).toBe("Reseña enviada, esperando aprobación");
    });
  });

  describe("GET /api/resenas/admin", () => {
    it("❌ debe rechazar acceso de usuario normal", async () => {
      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { id_rol: 1 },
          error: null,
        }),
      });

      const res = await request(app)
        .get("/api/resenas/admin")
        .set("Authorization", `Bearer ${tokenUsuario}`);

      expect(res.statusCode).toBe(403);
      expect(res.body.message).toBe("No tienes permisos");
    });

    it("✅ debe permitir acceso a administrador", async () => {
      supabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { id_rol: 2 },
          error: null,
        }),
      }).mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((cb) => cb({
          data: [
            {
              id: 1,
              comentario: "Buena calidad",
              estado: "pendiente",
              producto: { nombre_producto: "Café Especial" },
            },
          ],
          error: null,
        })),
      });

      const res = await request(app)
        .get("/api/resenas/admin")
        .set("Authorization", `Bearer ${tokenAdmin}`);

      expect(res.statusCode).toBe(200);
      expect(res.body[0].producto_nombre).toBe("Café Especial");
    });
  });

  describe("PATCH /api/resenas/admin/:id", () => {
    it("✅ debe aprobar una reseña como administrador", async () => {
      supabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { id_rol: 2 },
          error: null,
        }),
      }).mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { producto_id: 5 },
          error: null,
        }),
      }).mockReturnValueOnce({
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await request(app)
        .patch("/api/resenas/admin/1")
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .send({ estado: "aprobada" });

      expect(res.statusCode).toBe(200);
      expect(res.body.message).toBe("Reseña actualizada correctamente");
    });

    it("❌ debe devolver 404 si la reseña no existe", async () => {
      supabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { id_rol: 2 },
          error: null,
        }),
      }).mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      });

      const res = await request(app)
        .patch("/api/resenas/admin/999")
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .send({ estado: "aprobada" });

      expect(res.statusCode).toBe(404);
      expect(res.body.message).toBe("Reseña no encontrada");
    });
  });
});
