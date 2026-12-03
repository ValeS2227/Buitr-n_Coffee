
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
  rpc: jest.fn(),
}));

jest.mock("../utils/emailService", () => ({
  enviarCorreoAlertaStock: jest.fn().mockResolvedValue(true),
}));

const supabase = require("../config/supabaseClient.js");
const { enviarCorreoAlertaStock } = require("../utils/emailService.js");
const router = require("../routes/estadisticas.routes.js");

const app = express();
app.use("/api/estadisticas", router);

const tokenAdmin = jwt.sign(
  { id: 1, rol: 2 },
  "secreto123"
);

describe("Pruebas de resumen de productos", () => {

  beforeEach(() => jest.clearAllMocks());

  test("Debe generar correctamente el resumen de productos", async () => {
    supabase.rpc.mockResolvedValue({
      data: [
        { nombre_producto: "Cafe Geisha" },
        { nombre_producto: "Cafe tostado" },
      ],
      error: null,
    });

    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [
              {
                id: 1,
                nombre_producto: "Cafe molido",
                stock: 3,
                precio: 12000,
                imagen: "cafe.jpg",
              },
            ],
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/resumen-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.success).toBe(true);
    expect(respuesta.body.data.total_mas_vendidos).toBe(2);
    expect(respuesta.body.data.total_stock_bajo).toBe(1);
    expect(enviarCorreoAlertaStock).toHaveBeenCalled();
  });

  test("Debe devolver error si falla la consulta de productos vendidos", async () => {
    supabase.rpc.mockResolvedValue({
      data: null,
      error: { message: "Error de consulta" },
    });

    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [],
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/resumen-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.success).toBe(false);
    expect(respuesta.body.message).toBe(
      "Error al obtener estadísticas"
    );
  });

  test("No debe enviar correo cuando no hay productos con stock bajo", async () => {
    supabase.rpc.mockResolvedValue({
      data: [],
      error: null,
    });

    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [],
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/resumen-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(enviarCorreoAlertaStock).not.toHaveBeenCalled();
  });

});
