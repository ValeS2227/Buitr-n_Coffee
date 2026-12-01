
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../config/supabaseClient.", () => ({
  from: jest.fn(),
  rpc: jest.fn(),
}));

jest.mock("../utils/emailService", () => ({
  enviarCorreoAlertaStock: jest.fn().mockResolvedValue(true),
}));

const supabase = require("../config/supabaseAuthClient.js");
const router = require("../routes/estadisticas.routes.js");

const app = express();
app.use("/api/estadisticas", router);

const tokenAdmin = jwt.sign(
  { id: 1, rol: 2 },
  "secreto123"
);

describe("Pruebas de alertas de stock", () => {

  beforeEach(() => jest.clearAllMocks());

  test("Debe generar alertas de productos con stock bajo", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [
              { nombre_producto: "Cafe tostado", stock: 3 },
              { nombre_producto: "Cafe molido", stock: 5 },
            ],
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .post("/api/estadisticas/alerta-stock")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.success).toBe(true);
    expect(respuesta.body.message).toBe(
      "Alerta generada correctamente"
    );
    expect(respuesta.body.alertas).toHaveLength(2);
  });

  test("Debe informar cuando no hay productos con stock bajo", async () => {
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
      .post("/api/estadisticas/alerta-stock")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.message).toBe(
      "No hay productos con stock bajo"
    );
  });

  test("Debe devolver error cuando falla la consulta de stock", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: null,
            error: { message: "Error de Supabase" },
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .post("/api/estadisticas/alerta-stock")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.success).toBe(false);
    expect(respuesta.body.message).toBe(
      "Error consultando stock"
    );
  });

});
