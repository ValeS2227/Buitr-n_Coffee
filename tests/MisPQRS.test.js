
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
}));

const supabase = require("../config/supabaseClient");
const router = require("../routes/pqrs.routes.js");

const app = express();
app.use(express.json());
app.use("/api/pqrs", router);

const tokenUsuario = jwt.sign(
  { id: 10, rol: 1 },
  "secreto123"
);

describe("Pruebas para consultar mis PQRS", () => {

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("Debe mostrar las PQRS del usuario autenticado", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [
              {
                id: 1,
                codigo_referencia: "PQRS001",
                tipo: "Reclamo",
                descripcion: "Problema con pedido",
                estado: "pendiente",
                fecha_creacion: "2026-11-25",
                respuesta: null,
              },
            ],
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/pqrs/mis-pqrs")
      .set("Authorization", `Bearer ${tokenUsuario}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toHaveLength(1);
    expect(respuesta.body[0].Codigo_Referencia).toBe("PQRS001");
    expect(respuesta.body[0].Estado).toBe("pendiente");
  });

  test("Debe filtrar las PQRS por el ID del usuario", async () => {
    const eq = jest.fn().mockReturnValue({
      order: jest.fn().mockResolvedValue({
        data: [],
        error: null,
      }),
    });

    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({ eq }),
    });

    const respuesta = await request(app)
      .get("/api/pqrs/mis-pqrs")
      .set("Authorization", `Bearer ${tokenUsuario}`);

    expect(respuesta.status).toBe(200);
    expect(eq).toHaveBeenCalledWith("id_usuario", 10);
  });

  test("Debe rechazar solicitudes sin token", async () => {
    const respuesta = await request(app)
      .get("/api/pqrs/mis-pqrs");

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.message).toBe("Token requerido");
  });

  test("Debe rechazar tokens inválidos", async () => {
    const respuesta = await request(app)
      .get("/api/pqrs/mis-pqrs")
      .set("Authorization", "Bearer tokenincorrecto");

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.message).toBe("Token inválido");
  });

  test("Debe devolver error cuando falla la consulta de mis PQRS", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: null,
            error: { message: "Error de consulta" },
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/pqrs/mis-pqrs")
      .set("Authorization", `Bearer ${tokenUsuario}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.message).toBe(
      "Error al obtener tus PQRS"
    );
  });

});
