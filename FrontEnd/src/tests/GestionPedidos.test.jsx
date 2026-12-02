// Ejecutar con: npx jest GestionPedidos.test.jsx --verbose
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import GestionPedidos from "../Admin-paginas/GestionPedidos";

jest.mock("axios");
jest.mock("../config.js", () => ({
  API_URL: "http://localhost:3000",
  getImagen: (img) => img || "/sin-imagen.svg",
}));

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

const formato = (n) => n.toLocaleString();
const enDias = (d) => new Date(Date.now() + d * 24 * 60 * 60 * 1000 + 60 * 1000).toISOString();

const pedidosMock = [
  {
    ID_Pedido: 1, Nombre_usuario: "Ana", Apellido: "Ruiz", Correo: "ana@correo.com", Telefono: "3001111111",
    Fecha: "2026-11-20T10:00:00.000Z", CantidadProductos: 2, Total: 45000, Estado: "Pendiente",
    Fecha_Limite: enDias(2),
  },
  {
    ID_Pedido: 2, Nombre_usuario: "Luis", Apellido: "Gómez", Correo: "luis@correo.com", Telefono: "3002222222",
    Fecha: "2026-11-18T10:00:00.000Z", CantidadProductos: 1, Total: 30000, Estado: "Entregado",
    Fecha_Limite: "2026-11-20T10:00:00.000Z",
  },
  {
    ID_Pedido: 3, Nombre_usuario: "Marta", Apellido: "Pérez", Correo: "marta@otro.com", Telefono: "3003333333",
    Fecha: "2026-11-15T10:00:00.000Z", CantidadProductos: 3, Total: 90000, Estado: "Cancelado",
    Fecha_Limite: "2020-01-01T00:00:00.000Z",
  },
];

const detalleMock = [
  {
    Nombre_producto: "Café Geisha",
    Descripcion: "Café de origen con notas florales y cítricas muy marcadas",
    imagen: "geisha.jpg",
    Cantidad: 2,
    PrecioUnitario: 20000,
  },
];

const simularServidor = ({ pedidos = pedidosMock } = {}) => {
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/api/pedidos/admin/todos")) return Promise.resolve({ data: pedidos });
    if (url.includes("/api/pedidos/admin/detalle/")) return Promise.resolve({ data: detalleMock });
    return Promise.reject(new Error("URL no mockeada: " + url));
  });
};

const renderGestion = async () => {
  render(
    <MemoryRouter>
      <GestionPedidos />
    </MemoryRouter>
  );
  await screen.findByText("GESTIÓN DE PEDIDOS");
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("token", "token-admin");
  simularServidor();
  axios.patch.mockResolvedValue({ data: {} });
  jest.spyOn(window, "confirm").mockReturnValue(true);
  jest.spyOn(window, "alert").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("Gestión de pedidos: listado", () => {
  test("muestra 'Cargando pedidos...' mientras llega la respuesta", () => {
    axios.get.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter>
        <GestionPedidos />
      </MemoryRouter>
    );
    expect(screen.getByText("Cargando pedidos...")).toBeInTheDocument();
  });

  test("consulta todos los pedidos enviando el token del administrador", async () => {
    await renderGestion();
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/pedidos/admin/todos", {
      headers: { Authorization: "Bearer token-admin" },
    });
  });

  test("muestra una fila por pedido con su número de 6 dígitos", async () => {
    await renderGestion();
    expect(screen.getByText("#000001")).toBeInTheDocument();
    expect(screen.getByText("#000002")).toBeInTheDocument();
    expect(screen.getByText("#000003")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(4); // encabezado + 3 pedidos
  });

  test("cada fila muestra los datos del cliente, los artículos y el total", async () => {
    await renderGestion();
    expect(screen.getByText("Ana Ruiz")).toBeInTheDocument();
    expect(screen.getByText("ana@correo.com")).toBeInTheDocument();
    expect(screen.getByText("3001111111")).toBeInTheDocument();
    expect(screen.getByText("2 artículos")).toBeInTheDocument();
    expect(screen.getByText(`$${formato(45000)}`)).toBeInTheDocument();
  });

  test("el selector de cada pedido muestra su estado actual", async () => {
    await renderGestion();
    const selectores = screen.getAllByRole("combobox");
    expect(selectores[0]).toHaveValue("Pendiente");
    expect(selectores[1]).toHaveValue("Entregado");
    expect(selectores[2]).toHaveValue("Cancelado");
  });

  test("el selector ofrece los estados Pendiente, Entregado y Cancelado", async () => {
    await renderGestion();
    const opciones = within(screen.getAllByRole("combobox")[0]).getAllByRole("option");
    expect(opciones.map((o) => o.value)).toEqual(["Pendiente", "Entregado", "Cancelado"]);
  });

  test("muestra el tiempo restante o 'Vencido' según la fecha límite", async () => {
    await renderGestion();
    expect(screen.getByText(/día\(s\) restante\(s\)|hora\(s\) restante\(s\)/)).toBeInTheDocument();
    expect(screen.getAllByText("⏰ Vencido").length).toBeGreaterThanOrEqual(1);
  });

  test("si falla la consulta muestra 'Error al cargar los pedidos'", async () => {
    axios.get.mockRejectedValue(new Error("fallo"));
    await renderGestion();
    expect(screen.getByText("Error al cargar los pedidos")).toBeInTheDocument();
  });

  test("sin pedidos muestra 'No hay pedidos para mostrar'", async () => {
    simularServidor({ pedidos: [] });
    await renderGestion();
    expect(screen.getByText("No hay pedidos para mostrar")).toBeInTheDocument();
  });

  test("el botón 'Volver al Panel' navega a /admin", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: /Volver al Panel/ }));
    expect(mockNavigate).toHaveBeenCalledWith("/admin");
  });
});

describe("Gestión de pedidos: filtros y búsqueda", () => {
  test("los botones muestran el conteo por estado", async () => {
    await renderGestion();
    expect(screen.getByRole("button", { name: "Todos (3)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pendientes \(1\)/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Entregados \(1\)/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancelados \(1\)/ })).toBeInTheDocument();
  });

  test("'Pendientes' deja solo los pedidos pendientes", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: /Pendientes \(1\)/ }));
    expect(screen.getByText("#000001")).toBeInTheDocument();
    expect(screen.queryByText("#000002")).not.toBeInTheDocument();
    expect(screen.queryByText("#000003")).not.toBeInTheDocument();
  });

  test("'Entregados' deja solo los pedidos entregados", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: /Entregados \(1\)/ }));
    expect(screen.getByText("#000002")).toBeInTheDocument();
    expect(screen.queryByText("#000001")).not.toBeInTheDocument();
  });

  test("'Cancelados' deja solo los pedidos cancelados y 'Todos' los muestra otra vez", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: /Cancelados \(1\)/ }));
    expect(screen.getByText("#000003")).toBeInTheDocument();
    expect(screen.queryByText("#000001")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Todos (3)" }));
    expect(screen.getAllByRole("row")).toHaveLength(4);
  });

  test("el filtro seleccionado recibe la clase 'active'", async () => {
    await renderGestion();
    fireEvent.click(screen.getByRole("button", { name: /Entregados/ }));
    expect(screen.getByRole("button", { name: /Entregados/ })).toHaveClass("active");
    expect(screen.getByRole("button", { name: "Todos (3)" })).not.toHaveClass("active");
  });

  test("la búsqueda encuentra pedidos por nombre del cliente", async () => {
    await renderGestion();
    fireEvent.change(screen.getByPlaceholderText(/Buscar por usuario/), { target: { value: "ana" } });
    expect(screen.getByText("#000001")).toBeInTheDocument();
    expect(screen.queryByText("#000002")).not.toBeInTheDocument();
  });

  test("la búsqueda encuentra pedidos por apellido y por correo, sin importar mayúsculas", async () => {
    await renderGestion();
    const buscador = screen.getByPlaceholderText(/Buscar por usuario/);

    fireEvent.change(buscador, { target: { value: "GÓMEZ" } });
    expect(screen.getByText("#000002")).toBeInTheDocument();
    expect(screen.queryByText("#000001")).not.toBeInTheDocument();

    fireEvent.change(buscador, { target: { value: "otro.com" } });
    expect(screen.getByText("#000003")).toBeInTheDocument();
    expect(screen.queryByText("#000002")).not.toBeInTheDocument();
  });

  test("si la búsqueda no coincide muestra 'No hay pedidos para mostrar'", async () => {
    await renderGestion();
    fireEvent.change(screen.getByPlaceholderText(/Buscar por usuario/), { target: { value: "zzzz" } });
    expect(screen.getByText("No hay pedidos para mostrar")).toBeInTheDocument();
  });
});

describe("Gestión de pedidos: cambio de estado", () => {
  test("al elegir otro estado pide confirmación con el número de pedido", async () => {
    await renderGestion();
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "Entregado" } });
    expect(window.confirm).toHaveBeenCalledWith('¿Cambiar estado del pedido #1 a "Entregado"?');
  });

  test("al confirmar envía el PATCH con el nuevo estado y el token", async () => {
    await renderGestion();
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "Entregado" } });

    await waitFor(() =>
      expect(axios.patch).toHaveBeenCalledWith(
        "http://localhost:3000/api/pedidos/admin/estado/1",
        { estado: "Entregado" },
        { headers: { Authorization: "Bearer token-admin" } }
      )
    );
  });

  test("tras actualizar muestra el mensaje de éxito y recarga la lista", async () => {
    await renderGestion();
    const consultasAntes = axios.get.mock.calls.length;

    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "Cancelado" } });

    expect(await screen.findByText("Pedido #1 actualizado a Cancelado")).toBeInTheDocument();
    await waitFor(() => expect(axios.get.mock.calls.length).toBe(consultasAntes + 1));
  });

  test("si el administrador cancela la confirmación no se modifica el pedido", async () => {
    window.confirm.mockReturnValue(false);
    await renderGestion();

    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "Entregado" } });

    expect(axios.patch).not.toHaveBeenCalled();
  });

  test("si falla la actualización muestra 'Error al actualizar el estado'", async () => {
    axios.patch.mockRejectedValue(new Error("fallo"));
    await renderGestion();

    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "Entregado" } });

    expect(await screen.findByText("Error al actualizar el estado")).toBeInTheDocument();
  });
});

describe("Gestión de pedidos: detalle del pedido", () => {
  const abrirDetalle = async () => {
    await renderGestion();
    fireEvent.click(screen.getAllByRole("button", { name: "Ver detalles" })[0]);
    return screen.findByText(/Detalle del Pedido/);
  };

  test("'Ver detalles' consulta el detalle y abre el modal con los productos", async () => {
    await abrirDetalle();

    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/pedidos/admin/detalle/1", {
      headers: { Authorization: "Bearer token-admin" },
    });
    const modal = document.querySelector(".modal-content");
    expect(within(modal).getByText("Café Geisha")).toBeInTheDocument();
    expect(within(modal).getByText(/2 x \$/)).toHaveTextContent(`2 x $${formato(20000)}`);
    expect(within(modal).getByText(`$${formato(40000)}`)).toBeInTheDocument();
  });

  test("el botón 'Cerrar' cierra el modal", async () => {
    await abrirDetalle();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByText(/Detalle del Pedido/)).not.toBeInTheDocument();
  });

  test("el botón × cierra el modal", async () => {
    await abrirDetalle();
    fireEvent.click(screen.getByRole("button", { name: "×" }));
    expect(screen.queryByText(/Detalle del Pedido/)).not.toBeInTheDocument();
  });

  test("si falla la consulta del detalle avisa con una alerta y no abre el modal", async () => {
    axios.get.mockImplementation((url) =>
      url.endsWith("/api/pedidos/admin/todos")
        ? Promise.resolve({ data: pedidosMock })
        : Promise.reject(new Error("fallo"))
    );
    await renderGestion();

    fireEvent.click(screen.getAllByRole("button", { name: "Ver detalles" })[0]);

    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("Error al cargar el detalle del pedido"));
    expect(screen.queryByText(/Detalle del Pedido/)).not.toBeInTheDocument();
  });
});
