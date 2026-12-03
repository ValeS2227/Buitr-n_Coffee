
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

const supabase = require("../config/supabaseAuthClient.js");
const router = require("../routes/estadisticas.routes.js");

const app = express();
app.use("/api/estadisticas", router);

const tokenAdmin = jwt.sign(
  { id: 1, rol: 2 },
  "secreto123"
);

describe("Pruebas de productos más vendidos", () => {

  beforeEach(() => jest.clearAllMocks());

  test("Debe mostrar los productos más vendidos", async () => {
    supabase.rpc.mockResolvedValue({
      data: [
        { nombre_producto: "Cafe Geisha", total_vendido: 20 },
        { nombre_producto: "Cafe tostado", total_vendido: 15 },
      ],
      error: null,
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/top-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.success).toBe(true);
    expect(respuesta.body.data).toHaveLength(2);
  });

  test("Debe consultar solamente productos activos", async () => {
    supabase.rpc.mockResolvedValue({
      data: [],
      error: null,
    });

    await request(app)
      .get("/api/estadisticas/top-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(supabase.rpc).toHaveBeenCalledWith(
      "top_productos_vendidos",
      {
        solo_activos: true,
        limite: 10,
      }
    );
  });

  test("Debe devolver error cuando falla la consulta", async () => {
    supabase.rpc.mockResolvedValue({
      data: null,
      error: { message: "Error de base de datos" },
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/top-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.success).toBe(false);
    expect(respuesta.body.message).toBe(
      "Error al obtener estadísticas"
    );
  });

});
