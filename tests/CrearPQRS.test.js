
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

describe("Pruebas para crear PQRS", () => {

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("Debe crear una PQRS correctamente", async () => {
    supabase.from.mockReturnValue({
      insert: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({
            data: { id: 1 },
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .post("/api/pqrs")
      .send({
        nombre: "Juan Perez",
        email: "juan@gmail.com",
        telefono: "3001234567",
        tipo: "Reclamo",
        descripcion: "Problema con mi pedido",
        codigo_referencia: "PQRS001",
        id_usuario: 1,
      });

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.message).toBe(
      "PQRS creada correctamente"
    );
    expect(respuesta.body.id).toBe(1);
    expect(respuesta.body.codigo_referencia).toBe("PQRS001");
  });

  test("Debe rechazar la creación si faltan campos obligatorios", async () => {
    const respuesta = await request(app)
      .post("/api/pqrs")
      .send({
        nombre: "Juan Perez",
        email: "juan@gmail.com",
        tipo: "Reclamo",
      });

    expect(respuesta.status).toBe(400);
    expect(respuesta.body.message).toBe(
      "Faltan campos obligatorios"
    );

    expect(supabase.from).not.toHaveBeenCalled();
  });

  test("Debe crear una PQRS sin usuario registrado", async () => {
    const insert = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        single: jest.fn().mockResolvedValue({
          data: { id: 2 },
          error: null,
        }),
      }),
    });

    supabase.from.mockReturnValue({ insert });

    const respuesta = await request(app)
      .post("/api/pqrs")
      .send({
        nombre: "Maria Lopez",
        email: "maria@gmail.com",
        tipo: "Peticion",
        descripcion: "Solicito información",
        codigo_referencia: "PQRS002",
      });

    expect(respuesta.status).toBe(201);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id_usuario: null,
        estado: "pendiente",
      })
    );
  });

  test("Debe devolver error cuando falla el registro de PQRS", async () => {
    supabase.from.mockReturnValue({
      insert: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({
            data: null,
            error: { message: "Error de base de datos" },
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .post("/api/pqrs")
      .send({
        nombre: "Juan Perez",
        email: "juan@gmail.com",
        tipo: "Queja",
        descripcion: "Problema con el servicio",
        codigo_referencia: "PQRS003",
      });

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.message).toBe(
      "Error al crear PQRS"
    );
  });

});
