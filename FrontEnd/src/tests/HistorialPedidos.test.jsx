// Ejecutar con: npx jest HistorialPedidos.test.jsx --verbose
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import axios from "axios";
import HistorialCompras from "../components/HistorialCompras";

jest.mock("axios");
jest.mock("../config.js", () => ({ API_URL: "http://localhost:3000" }));
jest.mock("../components/ReciboPDF", () => () => null);
jest.mock("@react-pdf/renderer", () => ({
  PDFDownloadLink: ({ children }) => children({ loading: false, error: null }),
}));

const formato = (n) => n.toLocaleString();

const pedidos = [
  {
    ID_Pedido: 12,
    Fecha: "2026-11-20T10:00:00.000Z",
    Total: 45000,
    Estado: "Pendiente",
    CantidadProductos: 2,
    ProductosLista: ["Café Geisha", "Café Bourbon"],
  },
  {
    ID_Pedido: 9,
    Fecha: "2026-11-10T10:00:00.000Z",
    Total: 120000,
    Estado: "Entregado",
    CantidadProductos: 5,
    ProductosLista: ["Café A", "Café B", "Café C", "Café D", "Café E"],
  },
  {
    ID_Pedido: 4,
    Fecha: "2026-10-01T10:00:00.000Z",
    Total: 30000,
    Estado: "Cancelado",
    CantidadProductos: 1,
    ProductosLista: ["Café Cancelado"],
  },
];

const detalleMock = {
  ID_Pedido: 12,
  Fecha: "2026-11-20T10:00:00.000Z",
  Subtotal: 40000,
  Total: 45000,
  Estado: "Pendiente",
  Fecha_Limite: "2099-01-01T10:00:00.000Z",
  Pagado: false,
  items: [
    {
      Nombre_producto: "Café Geisha",
      Descripcion: "Café de origen con notas florales y cítricas muy marcadas",
      Cantidad: 2,
      PrecioUnitario: 20000,
      imagen: "geisha.jpg",
    },
  ],
};

const simularServidor = ({ historial = pedidos } = {}) => {
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/api/pedidos/historial")) return Promise.resolve({ data: historial });
    if (url.includes("/api/pedidos/detalle/")) return Promise.resolve({ data: detalleMock });
    if (url.endsWith("/api/auth/perfil")) return Promise.resolve({ data: { ID_Usuario: 7 } });
    return Promise.reject(new Error("URL no mockeada: " + url));
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("token", "token-falso");
  simularServidor();
  jest.spyOn(window, "alert").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("Historial: carga y estados", () => {
  test("muestra 'Cargando historial...' mientras llega la respuesta", () => {
    axios.get.mockReturnValue(new Promise(() => {}));
    render(<HistorialCompras />);
    expect(screen.getByText("Cargando historial...")).toBeInTheDocument();
  });

  test("consulta el historial del usuario enviando el token", async () => {
    render(<HistorialCompras />);
    await screen.findByText("Historial de Compras");
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/pedidos/historial", {
      headers: { Authorization: "Bearer token-falso" },
    });
  });

  test("sin compras muestra 'Aún no has realizado compras' y el botón 'Ir a la tienda'", async () => {
    simularServidor({ historial: [] });
    render(<HistorialCompras />);
    expect(await screen.findByText("Aún no has realizado compras")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ir a la tienda" })).toBeInTheDocument();
  });

  test("si falla la consulta muestra el mensaje de error", async () => {
    axios.get.mockRejectedValue(new Error("fallo"));
    render(<HistorialCompras />);
    expect(await screen.findByText("Error al cargar el historial de compras")).toBeInTheDocument();
  });
});

describe("Historial: lista de pedidos", () => {
  test("muestra una tarjeta por pedido con su número de 6 dígitos", async () => {
    render(<HistorialCompras />);
    await screen.findByText("Historial de Compras");

    expect(screen.getByText("Pedido #000012")).toBeInTheDocument();
    expect(screen.getByText("Pedido #000009")).toBeInTheDocument();
    expect(screen.getByText("Pedido #000004")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Ver detalles" })).toHaveLength(3);
  });

  test("cada tarjeta muestra la cantidad de artículos y el total", async () => {
    render(<HistorialCompras />);
    await screen.findByText("Historial de Compras");

    expect(screen.getByText("2 artículos")).toBeInTheDocument();
    expect(screen.getByText(`$${formato(45000)}`)).toBeInTheDocument();
    expect(screen.getByText("5 artículos")).toBeInTheDocument();
    expect(screen.getByText(`$${formato(120000)}`)).toBeInTheDocument();
  });

  test("muestra el estado de cada pedido", async () => {
    render(<HistorialCompras />);
    await screen.findByText("Historial de Compras");

    expect(screen.getByText("Pendiente")).toBeInTheDocument();
    expect(screen.getByText("Entregado")).toBeInTheDocument();
    expect(screen.getByText("Cancelado")).toBeInTheDocument();
  });

  test("muestra 'Vencido' si el pedido está pendiente, sin pagar y con la fecha límite pasada", async () => {
    simularServidor({
      historial: [{ ...pedidos[0], Fecha_Limite: "2020-01-01T00:00:00.000Z", Pagado: false }],
    });
    render(<HistorialCompras />);

    expect(await screen.findByText("Vencido")).toBeInTheDocument();
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
  });

  test("muestra hasta 3 productos por pedido y '+N más' para el resto", async () => {
    render(<HistorialCompras />);
    await screen.findByText("Historial de Compras");

    expect(screen.getByText("Café Geisha")).toBeInTheDocument();
    expect(screen.getByText("Café C")).toBeInTheDocument();
    expect(screen.queryByText("Café D")).not.toBeInTheDocument();
    expect(screen.getByText("+2 más")).toBeInTheDocument();
  });
});

describe("Historial: detalle del pedido", () => {
  const abrirDetalle = async () => {
    render(<HistorialCompras />);
    await screen.findByText("Historial de Compras");
    fireEvent.click(screen.getAllByRole("button", { name: "Ver detalles" })[0]);
    return screen.findByText("Detalle del Pedido #000012");
  };

  test("'Ver detalles' consulta el pedido y abre el modal con sus productos", async () => {
    await abrirDetalle();

    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/pedidos/detalle/12", {
      headers: { Authorization: "Bearer token-falso" },
    });
    const modal = screen.getByText("Detalle del Pedido #000012").closest(".modal-content");
    expect(within(modal).getByText("Café Geisha")).toBeInTheDocument();
    expect(within(modal).getByText(`2 x $${formato(20000)}`)).toBeInTheDocument();
    expect(within(modal).getByText(`$${formato(40000)}`, { selector: ".producto-subtotal" })).toBeInTheDocument();
  });

  test("el modal muestra el subtotal y el total del pedido", async () => {
    await abrirDetalle();

    const resumen = document.querySelector(".detalle-resumen");
    expect(within(resumen).getByText(`$${formato(40000)}`)).toBeInTheDocument();
    expect(within(resumen).getByText(`$${formato(45000)}`)).toBeInTheDocument();
  });

  test("el modal muestra el estado de pago y el botón para descargar el recibo", async () => {
    await abrirDetalle();

    expect(screen.getByText("Estado de pago:")).toBeInTheDocument();
    expect(screen.getByText("Pendiente", { selector: ".info-linea strong:not([style])" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Descargar Recibo/ })).toBeInTheDocument();
  });

  test("el botón × cierra el modal", async () => {
    await abrirDetalle();

    fireEvent.click(screen.getByRole("button", { name: "×" }));

    expect(screen.queryByText("Detalle del Pedido #000012")).not.toBeInTheDocument();
  });

  test("al hacer clic fuera del contenido del modal se cierra", async () => {
    await abrirDetalle();

    fireEvent.click(document.querySelector(".modal-overlay"));

    expect(screen.queryByText("Detalle del Pedido #000012")).not.toBeInTheDocument();
  });

  test("si falla la consulta del detalle avisa con una alerta y no abre el modal", async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith("/api/pedidos/historial")) return Promise.resolve({ data: pedidos });
      if (url.endsWith("/api/auth/perfil")) return Promise.resolve({ data: {} });
      return Promise.reject(new Error("fallo"));
    });
    render(<HistorialCompras />);
    await screen.findByText("Historial de Compras");

    fireEvent.click(screen.getAllByRole("button", { name: "Ver detalles" })[0]);

    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("Error al cargar el detalle del pedido"));
    expect(screen.queryByText(/Detalle del Pedido/)).not.toBeInTheDocument();
  });
});
