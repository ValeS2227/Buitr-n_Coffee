// Ejecutar con: npx jest AprobacionResenas.test.jsx --verbose
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import GestionResenas from "../Admin-paginas/GestionResenas";

jest.mock("axios");
jest.mock("../config.js", () => ({ API_URL: "http://localhost:3000" }));

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

const hacerResena = (id, estado, extra = {}) => ({
  id,
  estado,
  producto_nombre: `Producto ${id}`,
  nombre_usuario: `Usuario ${id}`,
  calificacion: 4,
  comentario: `Comentario ${id}`,
  fecha: "2026-11-10T10:00:00.000Z",
  ...extra,
});

const resenasMock = [
  hacerResena(1, "pendiente"),
  hacerResena(2, "pendiente"),
  hacerResena(3, "aprobada"),
  hacerResena(4, "rechazada"),
];

const renderGestion = async () => {
  render(
    <MemoryRouter>
      <GestionResenas />
    </MemoryRouter>
  );
  await screen.findByText("GESTIÓN DE RESEÑAS");
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("token", "token-admin");
  axios.get.mockResolvedValue({ data: resenasMock });
  axios.patch.mockResolvedValue({ data: {} });
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("Aprobación de reseñas: listado", () => {
  test("muestra 'Cargando reseñas...' mientras llega la respuesta", () => {
    axios.get.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter>
        <GestionResenas />
      </MemoryRouter>
    );
    expect(screen.getByText("Cargando reseñas...")).toBeInTheDocument();
  });

  test("consulta las reseñas de administración enviando el token", async () => {
    await renderGestion();
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/resenas/admin", {
      headers: { Authorization: "Bearer token-admin" },
    });
  });

  test("muestra una tarjeta por reseña con producto, usuario y comentario", async () => {
    await renderGestion();
    expect(screen.getByText("Producto 1")).toBeInTheDocument();
    expect(screen.getByText(/Usuario 1/)).toBeInTheDocument();
    expect(screen.getByText("Comentario 1")).toBeInTheDocument();
    expect(document.querySelectorAll(".resena-admin-card")).toHaveLength(4);
  });

  test("pinta las estrellas llenas según la calificación", async () => {
    axios.get.mockResolvedValue({ data: [hacerResena(1, "aprobada", { calificacion: 2 })] });
    await renderGestion();
    expect(document.querySelectorAll(".estrella-llena")).toHaveLength(2);
    expect(document.querySelectorAll(".estrella-vacia")).toHaveLength(3);
  });

  test("muestra la etiqueta de estado en español en cada reseña", async () => {
    await renderGestion();
    const tarjetas = document.querySelectorAll(".resena-admin-card");
    expect(within(tarjetas[0]).getByText("Pendiente")).toBeInTheDocument();
    expect(within(tarjetas[2]).getByText("Aprobada")).toBeInTheDocument();
    expect(within(tarjetas[3]).getByText("Rechazada")).toBeInTheDocument();
  });

  test("sin reseñas muestra 'No hay reseñas para mostrar'", async () => {
    axios.get.mockResolvedValue({ data: [] });
    await renderGestion();
    expect(screen.getByText("No hay reseñas para mostrar")).toBeInTheDocument();
  });

  test("si falla la consulta muestra 'Error al cargar las reseñas'", async () => {
    axios.get.mockRejectedValue(new Error("fallo"));
    await renderGestion();
    expect(screen.getByText("Error al cargar las reseñas")).toBeInTheDocument();
  });

  test("el botón 'Volver al Panel' navega a /admin", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: /Volver al Panel/ }));
    expect(mockNavigate).toHaveBeenCalledWith("/admin");
  });
});

describe("Aprobación de reseñas: filtros", () => {
  test("los botones muestran el conteo por estado", async () => {
    await renderGestion();
    expect(screen.getByRole("button", { name: "Todas (4)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pendientes (2)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aprobadas (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rechazadas (1)" })).toBeInTheDocument();
  });

  test("'Pendientes' deja solo las reseñas pendientes", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: "Pendientes (2)" }));
    expect(screen.getByText("Comentario 1")).toBeInTheDocument();
    expect(screen.getByText("Comentario 2")).toBeInTheDocument();
    expect(screen.queryByText("Comentario 3")).not.toBeInTheDocument();
    expect(screen.queryByText("Comentario 4")).not.toBeInTheDocument();
  });

  test("'Aprobadas' deja solo las reseñas aprobadas", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: "Aprobadas (1)" }));
    expect(screen.getByText("Comentario 3")).toBeInTheDocument();
    expect(screen.queryByText("Comentario 1")).not.toBeInTheDocument();
  });

  test("'Rechazadas' deja solo las reseñas rechazadas", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: "Rechazadas (1)" }));
    expect(screen.getByText("Comentario 4")).toBeInTheDocument();
    expect(screen.queryByText("Comentario 3")).not.toBeInTheDocument();
  });

  test("'Todas' vuelve a mostrar todas las reseñas", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: "Rechazadas (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Todas (4)" }));
    expect(document.querySelectorAll(".resena-admin-card")).toHaveLength(4);
  });

  test("un filtro sin reseñas muestra 'No hay reseñas para mostrar'", async () => {
    axios.get.mockResolvedValue({ data: [hacerResena(1, "pendiente")] });
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: "Aprobadas (0)" }));
    expect(screen.getByText("No hay reseñas para mostrar")).toBeInTheDocument();
  });

  test("el filtro seleccionado recibe la clase 'active'", async () => {
    await renderGestion();
    expect(screen.getByRole("button", { name: "Todas (4)" })).toHaveClass("active");
    fireEvent.click(screen.getByRole("button", { name: "Pendientes (2)" }));
    expect(screen.getByRole("button", { name: "Pendientes (2)" })).toHaveClass("active");
    expect(screen.getByRole("button", { name: "Todas (4)" })).not.toHaveClass("active");
  });
});

describe("Aprobación de reseñas: aprobar y rechazar", () => {
  test("solo las reseñas pendientes tienen botones Aprobar y Rechazar", async () => {
    await renderGestion();
    expect(screen.getAllByRole("button", { name: /✅ Aprobar/ })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /❌ Rechazar/ })).toHaveLength(2);
  });

  test("'Aprobar' envía el PATCH con estado 'aprobada' y el token", async () => {
    await renderGestion();
    fireEvent.click(screen.getAllByRole("button", { name: /✅ Aprobar/ })[0]);

    await waitFor(() =>
      expect(axios.patch).toHaveBeenCalledWith(
        "http://localhost:3000/api/resenas/admin/1",
        { estado: "aprobada" },
        { headers: { Authorization: "Bearer token-admin" } }
      )
    );
  });

  test("al aprobar muestra la confirmación y vuelve a cargar la lista", async () => {
    await renderGestion();
    const consultasAntes = axios.get.mock.calls.length;

    fireEvent.click(screen.getAllByRole("button", { name: /✅ Aprobar/ })[0]);

    expect(await screen.findByText("Reseña aprobada correctamente")).toBeInTheDocument();
    await waitFor(() => expect(axios.get.mock.calls.length).toBe(consultasAntes + 1));
  });

  test("'Rechazar' envía el PATCH con estado 'rechazada' y muestra la confirmación", async () => {
    await renderGestion();
    fireEvent.click(screen.getAllByRole("button", { name: /❌ Rechazar/ })[1]);

    await waitFor(() =>
      expect(axios.patch).toHaveBeenCalledWith(
        "http://localhost:3000/api/resenas/admin/2",
        { estado: "rechazada" },
        { headers: { Authorization: "Bearer token-admin" } }
      )
    );
    expect(await screen.findByText("Reseña rechazada correctamente")).toBeInTheDocument();
  });

  test("si falla la actualización muestra 'Error al actualizar la reseña'", async () => {
    axios.patch.mockRejectedValue(new Error("fallo"));
    await renderGestion();

    fireEvent.click(screen.getAllByRole("button", { name: /✅ Aprobar/ })[0]);

    expect(await screen.findByText("Error al actualizar la reseña")).toBeInTheDocument();
  });

  test("tras aprobar, la reseña deja de ser pendiente en la lista recargada", async () => {
    await renderGestion();
    axios.get.mockResolvedValue({
      data: [hacerResena(1, "aprobada"), hacerResena(2, "pendiente"), hacerResena(3, "aprobada"), hacerResena(4, "rechazada")],
    });

    fireEvent.click(screen.getAllByRole("button", { name: /✅ Aprobar/ })[0]);

    expect(await screen.findByRole("button", { name: "Pendientes (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aprobadas (2)" })).toBeInTheDocument();
  });
});
