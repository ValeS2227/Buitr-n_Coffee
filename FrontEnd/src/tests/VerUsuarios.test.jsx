import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import axios from "axios";
import VerUsuarios from "./VerUsuarios";

vi.mock("axios");
vi.mock("../config.js", () => ({ API_URL: "http://api.test" }));

const usuarios = [
  {
    ID_Usuario: 1,
    Nombre_usuario: "Admin",
    Apellido: "Root",
    Correo: "admin@test.com",
    Documento: "111",
    Telefono: "3001111111",
    ID_Rol: 2,
    Estado: true,
  },
  {
    ID_Usuario: 2,
    Nombre_usuario: "Luis",
    Apellido: "Perez",
    Correo: "luis@test.com",
    Documento: "222",
    Telefono: "3002222222",
    ID_Rol: 1,
    Estado: true,
  },
  {
    ID_Usuario: 3,
    Nombre_usuario: "Maria",
    Apellido: "Lopez",
    Correo: "maria@test.com",
    Documento: "333",
    Telefono: "3003333333",
    ID_Rol: 1,
    Estado: false,
  },
];

function renderPagina() {
  return render(
    <MemoryRouter initialEntries={["/usuarios/ver"]}>
      <Routes>
        <Route path="/usuarios/ver" element={<VerUsuarios />} />
        <Route path="/admin" element={<h1>Panel de administración</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

// Espera a que termine la carga y la tabla esté visible
async function renderCargada(data = usuarios) {
  axios.get.mockResolvedValue({ data });
  const r = renderPagina();
  await screen.findByRole("table");
  return r;
}

const numero = (container, clase) =>
  container.querySelector(`.estadistica-card.${clase} .estadistica-numero`).textContent;

// Vitest no limpia el DOM solo (a menos que uses `globals: true`)
afterEach(() => cleanup());

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("VerUsuarios: carga de datos", () => {
  it("muestra 'Cargando usuarios...' mientras espera la respuesta", async () => {
    let resolver;
    axios.get.mockReturnValue(new Promise((res) => (resolver = res)));

    renderPagina();

    expect(screen.getByText("Cargando usuarios...")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    resolver({ data: usuarios });
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByText("Cargando usuarios...")).not.toBeInTheDocument();
  });

  it("pide los usuarios a la API enviando el token del admin", async () => {
    localStorage.setItem("token", "jwt-admin");

    await renderCargada();

    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledWith("http://api.test/api/auth/usuarios", {
      headers: { Authorization: "Bearer jwt-admin" },
    });
  });

  it("muestra una fila por usuario con todos sus datos", async () => {
    await renderCargada();

    const fila = screen.getByText("luis@test.com").closest("tr");
    const celdas = within(fila)
      .getAllByRole("cell")
      .map((c) => c.textContent);

    expect(celdas).toEqual(["2", "Luis", "Perez", "luis@test.com", "222", "3002222222", "Usuario"]);
    expect(screen.getAllByRole("row")).toHaveLength(1 + usuarios.length); // encabezado + filas
  });

  it("muestra el rol como etiqueta: Administrador / Usuario / valor desconocido", async () => {
    await renderCargada([
      ...usuarios,
      { ...usuarios[1], ID_Usuario: 4, Correo: "raro@test.com", ID_Rol: 3 },
    ]);

    const rol = (correo) => within(screen.getByText(correo).closest("tr")).getAllByRole("cell")[6];

    expect(rol("admin@test.com")).toHaveTextContent("Administrador");
    expect(rol("admin@test.com").querySelector(".badge-admin")).toBeInTheDocument();
    expect(rol("luis@test.com").querySelector(".badge-usuario")).toBeInTheDocument();
    expect(rol("raro@test.com").querySelector(".badge-default")).toHaveTextContent("3");
  });

  it("muestra el error y una tabla vacía si falla la petición", async () => {
    axios.get.mockRejectedValue(new Error("Network Error"));

    const { container } = renderPagina();

    expect(await screen.findByText("Error al cargar los usuarios")).toBeInTheDocument();
    expect(screen.getByText("No hay usuarios para mostrar")).toBeInTheDocument();
    expect(numero(container, "total")).toBe("0");
  });

  it("muestra 'No hay usuarios para mostrar' si la lista viene vacía", async () => {
    await renderCargada([]);

    expect(screen.getByText("No hay usuarios para mostrar")).toBeInTheDocument();
  });
});

describe("VerUsuarios: estadísticas", () => {
  it("cuenta administradores, usuarios y total", async () => {
    const { container } = await renderCargada();

    expect(numero(container, "admin")).toBe("1");
    expect(numero(container, "usuario")).toBe("2");
    expect(numero(container, "total")).toBe("3");
  });

  it("las estadísticas no cambian al filtrar la tabla", async () => {
    const { container } = await renderCargada();

    fireEvent.click(screen.getByRole("button", { name: "Administradores" }));

    expect(numero(container, "admin")).toBe("1");
    expect(numero(container, "usuario")).toBe("2");
    expect(numero(container, "total")).toBe("3");
  });
});

describe("VerUsuarios: filtros", () => {
  it("empieza mostrando todos los usuarios con el filtro 'Todos' activo", async () => {
    await renderCargada();

    expect(screen.getByRole("button", { name: "Todos" })).toHaveClass("active");
    ["admin@test.com", "luis@test.com", "maria@test.com"].forEach((c) =>
      expect(screen.getByText(c)).toBeInTheDocument()
    );
  });

  it("'Administradores' muestra solo a los administradores", async () => {
    await renderCargada();

    fireEvent.click(screen.getByRole("button", { name: "Administradores" }));

    expect(screen.getByText("admin@test.com")).toBeInTheDocument();
    expect(screen.queryByText("luis@test.com")).not.toBeInTheDocument();
    expect(screen.queryByText("maria@test.com")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Administradores" })).toHaveClass("active");
    expect(screen.getByRole("button", { name: "Todos" })).not.toHaveClass("active");
  });

  it("'Usuarios' muestra solo a los usuarios normales", async () => {
    await renderCargada();

    fireEvent.click(screen.getByRole("button", { name: "Usuarios" }));

    expect(screen.queryByText("admin@test.com")).not.toBeInTheDocument();
    expect(screen.getByText("luis@test.com")).toBeInTheDocument();
    expect(screen.getByText("maria@test.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Usuarios" })).toHaveClass("active");
  });

  it("'Todos' vuelve a mostrar la lista completa", async () => {
    await renderCargada();

    fireEvent.click(screen.getByRole("button", { name: "Usuarios" }));
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));

    expect(screen.getAllByRole("row")).toHaveLength(1 + usuarios.length);
  });

  it("muestra 'No hay usuarios para mostrar' si el filtro no tiene resultados", async () => {
    await renderCargada(usuarios.filter((u) => u.ID_Rol === 1)); // sin administradores

    fireEvent.click(screen.getByRole("button", { name: "Administradores" }));

    expect(screen.getByText("No hay usuarios para mostrar")).toBeInTheDocument();
  });
});

describe("VerUsuarios: navegación", () => {
  it("'Volver al Panel' lleva a /admin", async () => {
    await renderCargada();

    fireEvent.click(screen.getByRole("button", { name: /volver al panel/i }));

    await waitFor(() => expect(screen.getByText("Panel de administración")).toBeInTheDocument());
  });
});