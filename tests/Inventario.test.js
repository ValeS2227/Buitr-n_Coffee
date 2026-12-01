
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

describe("Pruebas de inventario", () => {

  beforeEach(() => jest.clearAllMocks());

  test("Debe consultar productos con stock bajo", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [
              { id: 1, nombre_producto: "Cafe tostado", stock: 3 },
              { id: 2, nombre_producto: "Cafe molido", stock: 7 },
            ],
            error: null,
          }),
        }),
      }),
    });

    supabase.rpc.mockResolvedValue({
      data: [],
      error: null,
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/resumen-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.success).toBe(true);
    expect(respuesta.body.data.productos_stock_bajo).toHaveLength(2);
  });

  test("Debe ordenar los productos por stock ascendente", async () => {
    const order = jest.fn().mockResolvedValue({
      data: [],
      error: null,
    });

    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({ order }),
      }),
    });

    supabase.rpc.mockResolvedValue({
      data: [],
      error: null,
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/resumen-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(order).toHaveBeenCalledWith("stock", {
      ascending: true,
    });
  });

  test("Debe identificar los niveles de inventario", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lte: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [
              { id: 1, nombre_producto: "Cafe agotado", stock: 0 },
              { id: 2, nombre_producto: "Cafe bajo", stock: 3 },
              { id: 3, nombre_producto: "Cafe disponible", stock: 8 },
            ],
            error: null,
          }),
        }),
      }),
    });

    supabase.rpc.mockResolvedValue({
      data: [],
      error: null,
    });

    const respuesta = await request(app)
      .get("/api/estadisticas/resumen-productos")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    const productos = respuesta.body.data.productos_stock_bajo;

    expect(productos[0].nivel_stock).toBe("Crítico - Sin stock");
    expect(productos[1].nivel_stock).toBe("Muy bajo");
    expect(productos[2].nivel_stock).toBe("Bajo");
  });

});
