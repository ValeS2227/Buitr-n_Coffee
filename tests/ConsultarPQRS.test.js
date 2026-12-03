
const request = require("supertest");
const express = require("express");

jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
}));

const supabase = require("../config/supabaseClient");
const router = require("../routes/pqrs.routes.js");

const app = express();
app.use(express.json());
app.use("/api/pqrs", router);

describe("Pruebas para consultar PQRS", () => {

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("Debe consultar una PQRS por su código de referencia", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          maybeSingle: jest.fn().mockResolvedValue({
            data: {
              codigo_referencia: "PQRS001",
              tipo: "Reclamo",
              descripcion: "Problema con mi pedido",
              estado: "pendiente",
              fecha_creacion: "2026-11-25",
              respuesta: null,
            },
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/pqrs/consultar/PQRS001");

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.Codigo_Referencia).toBe("PQRS001");
    expect(respuesta.body.Tipo).toBe("Reclamo");
    expect(respuesta.body.Estado).toBe("pendiente");
  });

  test("Debe informar cuando no existe una PQRS con ese código", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          maybeSingle: jest.fn().mockResolvedValue({
            data: null,
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/pqrs/consultar/PQRS999");

    expect(respuesta.status).toBe(404);
    expect(respuesta.body.message).toBe(
      "No se encontró ninguna PQRS con ese código"
    );
  });

  test("Debe devolver error cuando falla la consulta", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          maybeSingle: jest.fn().mockResolvedValue({
            data: null,
            error: { message: "Error de Supabase" },
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/pqrs/consultar/PQRS001");

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.message).toBe("Error de Supabase");
  });

});
