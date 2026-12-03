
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

const tokenAdmin = jwt.sign(
  { id: 1, rol: 2 },
  "secreto123"
);

const tokenUsuario = jwt.sign(
  { id: 10, rol: 1 },
  "secreto123"
);

describe("Pruebas para administrar PQRS", () => {

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("Debe mostrar todas las PQRS al administrador", async () => {
    supabase.from.mockReturnValue({
      select: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({
          data: [
            {
              id: 1,
              codigo_referencia: "PQRS001",
              id_usuario: 10,
              nombre: "Juan Perez",
              email: "juan@gmail.com",
              telefono: "3001234567",
              tipo: "Reclamo",
              descripcion: "Problema con pedido",
              estado: "pendiente",
              fecha_creacion: "2026-11-25",
              fecha_actualizacion: null,
              respuesta: null,
              usuario: {
                nombre_usuario: "Juan",
                correo: "juan@gmail.com",
              },
            },
          ],
          error: null,
        }),
      }),
    });

    const respuesta = await request(app)
      .get("/api/pqrs/admin")
      .set("Authorization", `Bearer ${tokenAdmin}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toHaveLength(1);
    expect(respuesta.body[0].Codigo_Referencia).toBe("PQRS001");
    expect(respuesta.body[0].UsuarioNombre).toBe("Juan");
  });

  test("Debe rechazar el acceso de usuarios normales al listado administrativo", async () => {
    const respuesta = await request(app)
      .get("/api/pqrs/admin")
      .set("Authorization", `Bearer ${tokenUsuario}`);

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.message).toBe(
      "No tienes permisos para ver PQRS"
    );
  });

  test("Debe actualizar el estado de una PQRS", async () => {
    supabase.from.mockReturnValue({
      update: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue({
            data: [{ id: 1 }],
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .patch("/api/pqrs/admin/1")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        estado: "resuelta",
        respuesta: "Su solicitud fue atendida correctamente",
      });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.message).toBe(
      "PQRS actualizada correctamente"
    );
  });

  test("Debe rechazar la actualización de usuarios normales", async () => {
    const respuesta = await request(app)
      .patch("/api/pqrs/admin/1")
      .set("Authorization", `Bearer ${tokenUsuario}`)
      .send({
        estado: "resuelta",
        respuesta: "Solicitud atendida",
      });

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.message).toBe("No tienes permisos");
  });

  test("Debe informar cuando la PQRS no existe", async () => {
    supabase.from.mockReturnValue({
      update: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue({
            data: [],
            error: null,
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .patch("/api/pqrs/admin/999")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        estado: "resuelta",
        respuesta: "Solicitud atendida",
      });

    expect(respuesta.status).toBe(404);
    expect(respuesta.body.message).toBe("PQRS no encontrada");
  });

  test("Debe devolver error cuando falla la actualización", async () => {
    supabase.from.mockReturnValue({
      update: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue({
            data: null,
            error: { message: "Error de actualización" },
          }),
        }),
      }),
    });

    const respuesta = await request(app)
      .patch("/api/pqrs/admin/1")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        estado: "resuelta",
      });

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.message).toBe(
      "Error de actualización"
    );
  });

});
