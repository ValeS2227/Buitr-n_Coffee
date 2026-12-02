// Ejecutar con: npx jest Carrito.test.jsx --verbose
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import Carrito from "../paginas/Carrito";
import { CarritoProvider, useCarrito } from "../context/CarritoContext";

jest.mock("axios");
jest.mock("../config.js", () => ({
  API_URL: "http://localhost:3000",
  getImagen: (img) => img || "/sin-imagen.svg",
}));
jest.mock("../components/HeaderGlobal", () => () => <header>Header Global</header>);
jest.mock("../components/Footer", () => () => <footer>Footer Global</footer>);
jest.mock("../components/ReciboPDF", () => () => null);
jest.mock("@react-pdf/renderer", () => ({
  PDFDownloadLink: ({ children }) => children({ loading: false, error: null }),
}));

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

const formato = (n) => n.toLocaleString();

const itemGeisha = {
  ID_Carrito: 10,
  ID_Producto: 1,
  Nombre_producto: "Café Geisha",
  Descripcion: "Café de origen con notas florales y cítricas",
  Precio: 25000,
  Cantidad: 1,
  imagen: "geisha.jpg",
};
const itemBourbon = {
  ID_Carrito: 11,
  ID_Producto: 2,
  Nombre_producto: "Café Bourbon",
  Descripcion: "Café dulce y balanceado de altura",
  Precio: 10000,
  Cantidad: 2,
  imagen: "bourbon.jpg",
};
const usuarioMock = { ID_Usuario: 7, Nombre_usuario: "Ana", Apellido: "Ruiz" };

// "Servidor" simulado: guarda los items y recalcula el total en cada cambio
let items;
const carritoServidor = () => ({
  items: items.map((i) => ({ ...i })),
  total: items.reduce((s, i) => s + i.Precio * i.Cantidad, 0),
});

const simularServidor = () => {
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/api/carrito")) return Promise.resolve({ data: carritoServidor() });
    if (url.endsWith("/api/auth/perfil")) return Promise.resolve({ data: usuarioMock });
    return Promise.reject(new Error("URL no mockeada: " + url));
  });
  axios.put.mockImplementation((url, body) => {
    const id = Number(url.split("/").pop());
    items = items.map((i) => (i.ID_Carrito === id ? { ...i, Cantidad: body.cantidad } : i));
    return Promise.resolve({ data: {} });
  });
  axios.delete.mockImplementation((url) => {
    if (url.endsWith("/vaciar")) items = [];
    else {
      const id = Number(url.split("/").pop());
      items = items.filter((i) => i.ID_Carrito !== id);
    }
    return Promise.resolve({ data: {} });
  });
  axios.post.mockResolvedValue({
    data: { ID_Pedido: 55, fecha_limite: "2026-12-05T10:00:00.000Z", pedido: { subtotal: 45000, total: 45000 } },
  });
};

const renderCarrito = async () => {
  render(
    <MemoryRouter>
      <CarritoProvider>
        <Carrito />
      </CarritoProvider>
    </MemoryRouter>
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("token", "token-falso");
  items = [{ ...itemGeisha }, { ...itemBourbon }]; // subtotal 45.000
  simularServidor();
  jest.spyOn(window, "alert").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("Carrito: visualización", () => {
  test("muestra 'Cargando carrito...' mientras llega la respuesta", () => {
    axios.get.mockReturnValue(new Promise(() => {})); // nunca responde
    render(
      <MemoryRouter>
        <CarritoProvider>
          <Carrito />
        </CarritoProvider>
      </MemoryRouter>
    );
    expect(screen.getByText("Cargando carrito...")).toBeInTheDocument();
  });

  test("consulta el carrito del usuario enviando el token", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/carrito", {
      headers: { Authorization: "Bearer token-falso" },
    });
  });

  test("sin productos muestra 'Tu carrito está vacío' y el botón 'Ver productos'", async () => {
    items = [];
    await renderCarrito();
    expect(await screen.findByText("Tu carrito está vacío")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver productos" })).toBeInTheDocument();
  });

  test("sin sesión no consulta el servidor y muestra el carrito vacío", async () => {
    localStorage.clear();
    await renderCarrito();
    expect(await screen.findByText("Tu carrito está vacío")).toBeInTheDocument();
    expect(axios.get).not.toHaveBeenCalled();
  });

  test("muestra una fila por producto con nombre, precio unitario y subtotal", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");

    expect(screen.getByText("Café Geisha")).toBeInTheDocument();
    expect(screen.getByText("Café Bourbon")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3); // encabezado + 2 productos
    // Bourbon: 2 x $10.000 = $20.000
    expect(screen.getByText(`$${formato(20000)}`)).toBeInTheDocument();
  });

  test("muestra los encabezados de la tabla", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");
    ["Producto", "Precio", "Cantidad", "Subtotal"].forEach((t) =>
      expect(screen.getByRole("columnheader", { name: t })).toBeInTheDocument()
    );
  });

  test("el resumen cobra $5.000 de envío cuando el subtotal es menor a $50.000", async () => {
    await renderCarrito();
    await screen.findByText("Resumen del pedido");

    const resumen = screen.getByText("Resumen del pedido").closest(".carrito-resumen");
    expect(within(resumen).getByText(`$${formato(45000)}`)).toBeInTheDocument(); // subtotal
    expect(within(resumen).getByText(`$${formato(5000)}`)).toBeInTheDocument(); // envío
    expect(within(resumen).getByText(`$${formato(50000)}`)).toBeInTheDocument(); // total
  });

  test("el envío es 'Gratis' cuando el subtotal es de $50.000 o más", async () => {
    items = [{ ...itemGeisha, Cantidad: 2 }]; // 2 x 25.000 = 50.000
    await renderCarrito();
    await screen.findByText("Resumen del pedido");

    const resumen = screen.getByText("Resumen del pedido").closest(".carrito-resumen");
    expect(within(resumen).getByText("Gratis")).toBeInTheDocument();
  });
});

describe("Carrito: operaciones sobre los productos", () => {
  test("al cambiar la cantidad envía el PUT con la nueva cantidad y refresca el carrito", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");

    const [inputGeisha] = screen.getAllByRole("spinbutton");
    fireEvent.change(inputGeisha, { target: { value: "3" } });

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        "http://localhost:3000/api/carrito/actualizar/10",
        { cantidad: 3 },
        { headers: { Authorization: "Bearer token-falso" } }
      )
    );
    // Subtotal de la fila actualizado: 3 x 25.000 = 75.000
    expect(await screen.findAllByText(`$${formato(75000)}`)).not.toHaveLength(0);
  });

  test("el botón eliminar quita el producto del carrito", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");

    fireEvent.click(screen.getAllByRole("button", { name: "🗑️" })[0]);

    await waitFor(() =>
      expect(axios.delete).toHaveBeenCalledWith(
        "http://localhost:3000/api/carrito/eliminar/10",
        { headers: { Authorization: "Bearer token-falso" } }
      )
    );
    await waitFor(() => expect(screen.queryByText("Café Geisha")).not.toBeInTheDocument());
    expect(screen.getByText("Café Bourbon")).toBeInTheDocument();
  });

  test("'Vaciar carrito' elimina todo y muestra el carrito vacío", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");

    fireEvent.click(screen.getByRole("button", { name: "Vaciar carrito" }));

    await waitFor(() =>
      expect(axios.delete).toHaveBeenCalledWith(
        "http://localhost:3000/api/carrito/vaciar",
        { headers: { Authorization: "Bearer token-falso" } }
      )
    );
    expect(await screen.findByText("Tu carrito está vacío")).toBeInTheDocument();
  });

  test("el botón de ePayco lleva a la ruta /pago", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");

    fireEvent.click(screen.getByRole("button", { name: /ePayco/ }));

    expect(mockNavigate).toHaveBeenCalledWith("/pago");
  });
});

describe("Carrito: confirmar el pedido", () => {
  test("con sesión consulta el perfil y muestra el selector con las 3 formas de pago", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");

    fireEvent.click(screen.getByRole("button", { name: "Continuar con el Pedido" }));

    expect(await screen.findByText("Método de pago:")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/auth/perfil", {
      headers: { Authorization: "Bearer token-falso" },
    });
    expect(screen.getByRole("option", { name: "Efectivo contra entrega" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Transferencia bancaria" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Tarjeta débito/crédito" })).toBeInTheDocument();
  });

  test("'Cancelar' oculta el formulario de pago", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");
    fireEvent.click(screen.getByRole("button", { name: "Continuar con el Pedido" }));
    await screen.findByText("Método de pago:");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByText("Método de pago:")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar con el Pedido" })).toBeInTheDocument();
  });

  test("avisa si no se pueden cargar los datos del usuario", async () => {
    axios.get.mockImplementation((url) =>
      url.endsWith("/api/carrito")
        ? Promise.resolve({ data: carritoServidor() })
        : Promise.reject(new Error("fallo"))
    );
    await renderCarrito();
    await screen.findByText("Mi Carrito");

    fireEvent.click(screen.getByRole("button", { name: "Continuar con el Pedido" }));

    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("Error al obtener datos del usuario"));
    expect(screen.queryByText("Método de pago:")).not.toBeInTheDocument();
  });

  test("'Confirmar Pedido' envía el POST con el método elegido y muestra el comprobante", async () => {
    await renderCarrito();
    await screen.findByText("Mi Carrito");
    fireEvent.click(screen.getByRole("button", { name: "Continuar con el Pedido" }));
    await screen.findByText("Método de pago:");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Transferencia" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Pedido" }));

    expect(await screen.findByText("¡Pedido realizado con éxito!")).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith(
      "http://localhost:3000/api/pedidos",
      { ID_Usuario: 7, metodoPago: "Transferencia" },
      { headers: { Authorization: "Bearer token-falso" } }
    );
    expect(screen.getByText(/#55/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Descargar Recibo/ })).toBeInTheDocument();
    // El carrito queda vacío en el servidor después de la compra
    expect(axios.delete).toHaveBeenCalledWith(
      "http://localhost:3000/api/carrito/vaciar",
      expect.anything()
    );
  });

  test("si el servidor rechaza la compra muestra su mensaje y no muestra el comprobante", async () => {
    axios.post.mockRejectedValue({ response: { data: { message: "El carrito está vacío" } } });
    await renderCarrito();
    await screen.findByText("Mi Carrito");
    fireEvent.click(screen.getByRole("button", { name: "Continuar con el Pedido" }));
    await screen.findByText("Método de pago:");

    fireEvent.click(screen.getByRole("button", { name: "Confirmar Pedido" }));

    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("El carrito está vacío"));
    expect(screen.queryByText("¡Pedido realizado con éxito!")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar Pedido" })).toBeEnabled();
  });
});

describe("Carrito: contexto (agregar productos)", () => {
  const Consumidor = () => {
    const { agregarAlCarrito, carrito } = useCarrito();
    return (
      <>
        <span data-testid="cantidad-items">{carrito.items.length}</span>
        <button onClick={() => agregarAlCarrito(5, 2)}>agregar</button>
      </>
    );
  };
  const renderConsumidor = () =>
    render(
      <CarritoProvider>
        <Consumidor />
      </CarritoProvider>
    );

  test("agregarAlCarrito envía el POST con producto y cantidad, y recarga el carrito", async () => {
    renderConsumidor();
    await waitFor(() => expect(screen.getByTestId("cantidad-items")).toHaveTextContent("2"));

    fireEvent.click(screen.getByText("agregar"));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        "http://localhost:3000/api/carrito/agregar",
        { productoId: 5, cantidad: 2 },
        { headers: { Authorization: "Bearer token-falso" } }
      )
    );
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("Producto agregado al carrito"));
  });

  test("agregarAlCarrito sin sesión avisa que debe iniciar sesión y no llama al servidor", async () => {
    localStorage.clear();
    renderConsumidor();

    fireEvent.click(screen.getByText("agregar"));

    expect(window.alert).toHaveBeenCalledWith("Debes iniciar sesión para agregar productos al carrito");
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("si el servidor falla al agregar muestra el mensaje de error", async () => {
    axios.post.mockRejectedValue({ response: { data: { message: "ID de producto requerido" } } });
    renderConsumidor();
    await waitFor(() => expect(screen.getByTestId("cantidad-items")).toHaveTextContent("2"));

    fireEvent.click(screen.getByText("agregar"));

    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("ID de producto requerido"));
  });

  test("si el token expiró (401) el carrito queda vacío", async () => {
    axios.get.mockRejectedValue({ response: { status: 401 } });
    renderConsumidor();
    await waitFor(() => expect(axios.get).toHaveBeenCalled());
    expect(screen.getByTestId("cantidad-items")).toHaveTextContent("0");
  });
});
