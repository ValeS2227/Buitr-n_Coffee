// Ejecutar con: npx jest GestionProductos.test.jsx --verbose
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import VerProductos from "../Admin-paginas/VerProductos";
import CrearProducto from "../Admin-paginas/CrearProducto";
import ActualizarProducto from "../Admin-paginas/ActualizarProducto";
import InhabilitarProducto from "../Admin-paginas/InhabilitarProducto";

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

const productosMock = [
  { ID_Producto: 1, Nombre_producto: "Café Geisha", Descripcion: "Café de origen", Categoria: "Fino",
    Precio: 40000, Stock: 25, imagen: "geisha.jpg", Estado: true },
  { ID_Producto: 2, Nombre_producto: "Café Bourbon", Descripcion: "", Categoria: "Tostado",
    Precio: 30000, Stock: 5, imagen: "", Estado: true },
  { ID_Producto: 3, Nombre_producto: "Café Antiguo", Descripcion: "Descontinuado", Categoria: "Molido",
    Precio: 20000, Stock: 0, imagen: "viejo.jpg", Estado: false },
];

const renderEn = (Componente) =>
  render(
    <MemoryRouter>
      <Componente />
    </MemoryRouter>
  );

const campo = (nombre) => document.querySelector(`[name="${nombre}"]`);
const enviarFormulario = (boton) => fireEvent.submit(screen.getByRole("button", { name: boton }).closest("form"));

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("token", "token-admin");
  axios.get.mockResolvedValue({ data: productosMock });
  jest.spyOn(window, "confirm").mockReturnValue(true);
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
  global.URL.createObjectURL = jest.fn(() => "blob:vista-previa");
  global.URL.revokeObjectURL = jest.fn();
});
afterEach(() => jest.restoreAllMocks());

// ------------------------------------------------------------------
describe("Ver productos", () => {
  test("muestra 'Cargando productos...' mientras llega la respuesta", () => {
    axios.get.mockReturnValue(new Promise(() => {}));
    renderEn(VerProductos);
    expect(screen.getByText("Cargando productos...")).toBeInTheDocument();
  });

  test("consulta el listado enviando el token", async () => {
    renderEn(VerProductos);
    await screen.findByText("LISTA DE PRODUCTOS");
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/productos", {
      headers: { Authorization: "Bearer token-admin" },
    });
  });

  test("muestra una fila por producto con nombre, categoría, precio y stock", async () => {
    renderEn(VerProductos);
    await screen.findByText("LISTA DE PRODUCTOS");
    expect(screen.getAllByRole("row")).toHaveLength(4); // encabezado + 3 productos
    const fila = screen.getByText("Café Geisha").closest("tr");
    expect(within(fila).getByText("Fino")).toBeInTheDocument();
    expect(within(fila).getByText(`$${formato(40000)}`)).toBeInTheDocument();
    expect(within(fila).getByText("25")).toBeInTheDocument();
  });

  test("marca con 'stock-bajo' los productos con menos de 10 unidades", async () => {
    renderEn(VerProductos);
    await screen.findByText("LISTA DE PRODUCTOS");
    expect(screen.getByText("5")).toHaveClass("stock-bajo");
    expect(screen.getByText("25")).not.toHaveClass("stock-bajo");
  });

  test("muestra '-' cuando el producto no tiene descripción", async () => {
    renderEn(VerProductos);
    await screen.findByText("LISTA DE PRODUCTOS");
    expect(within(screen.getByText("Café Bourbon").closest("tr")).getByText("-")).toBeInTheDocument();
  });

  test("sin productos muestra 'No hay productos registrados'", async () => {
    axios.get.mockResolvedValue({ data: [] });
    renderEn(VerProductos);
    expect(await screen.findByText("No hay productos registrados")).toBeInTheDocument();
  });

  test("si falla la consulta muestra 'Error al cargar los productos'", async () => {
    axios.get.mockRejectedValue(new Error("fallo"));
    renderEn(VerProductos);
    expect(await screen.findByText("Error al cargar los productos")).toBeInTheDocument();
  });

  test("el botón 'Volver al Panel' navega a /admin", async () => {
    renderEn(VerProductos);
    await screen.findByText("LISTA DE PRODUCTOS");
    fireEvent.click(screen.getByRole("button", { name: /Volver al Panel/ }));
    expect(mockNavigate).toHaveBeenCalledWith("/admin");
  });
});

// ------------------------------------------------------------------
describe("Crear producto", () => {
  const llenarFormulario = (extra = {}) => {
    const datos = {
      Nombre_producto: "Café Nuevo",
      Categoria: "Tostado",
      Precio: "25000",
      Stock: "10",
      ...extra,
    };
    Object.entries(datos).forEach(([nombre, valor]) =>
      fireEvent.change(campo(nombre), { target: { name: nombre, value: valor } })
    );
  };
  const subirImagen = (archivo) =>
    fireEvent.change(screen.getByLabelText(/Imagen del producto/), { target: { files: [archivo] } });
  const imagenPng = () => new File(["contenido"], "nuevo.png", { type: "image/png" });

  test("muestra los campos del formulario y los botones 'Crear Producto' y 'Limpiar'", () => {
    renderEn(CrearProducto);
    expect(screen.getByText("CREAR NUEVO PRODUCTO")).toBeInTheDocument();
    ["Nombre_producto", "Descripcion", "Categoria", "Precio", "Stock"].forEach((n) =>
      expect(campo(n)).toBeInTheDocument()
    );
    expect(screen.getByLabelText(/Imagen del producto/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear Producto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Limpiar" })).toBeInTheDocument();
  });

  test("el selector de categoría ofrece las 5 categorías", () => {
    renderEn(CrearProducto);
    const categorias = within(campo("Categoria")).getAllByRole("option").map((o) => o.value);
    expect(categorias).toEqual(["", "Tostado", "Fino", "Molido", "Grano", "Especial"]);
  });

  test("exige el nombre del producto", () => {
    renderEn(CrearProducto);
    llenarFormulario({ Nombre_producto: "   " });
    enviarFormulario("Crear Producto");
    expect(screen.getByText("El nombre del producto es obligatorio")).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("exige la categoría", () => {
    renderEn(CrearProducto);
    llenarFormulario({ Categoria: "" });
    enviarFormulario("Crear Producto");
    expect(screen.getByText("La categoría es obligatoria")).toBeInTheDocument();
  });

  test("exige un precio mayor a 0", () => {
    renderEn(CrearProducto);
    llenarFormulario({ Precio: "0" });
    enviarFormulario("Crear Producto");
    expect(screen.getByText("El precio debe ser mayor a 0")).toBeInTheDocument();
  });

  test("exige seleccionar una imagen", () => {
    renderEn(CrearProducto);
    llenarFormulario();
    enviarFormulario("Crear Producto");
    expect(screen.getByText("Selecciona una imagen para el producto")).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("no acepta un stock negativo", () => {
    renderEn(CrearProducto);
    llenarFormulario({ Stock: "-3" });
    subirImagen(imagenPng());
    enviarFormulario("Crear Producto");
    expect(screen.getByText("El stock no puede ser negativo")).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("rechaza archivos que no son una imagen JPG, PNG, WEBP o AVIF", () => {
    renderEn(CrearProducto);
    subirImagen(new File(["texto"], "notas.txt", { type: "text/plain" }));
    expect(screen.getByText("Selecciona una imagen JPG, PNG, WEBP o AVIF")).toBeInTheDocument();
  });

  test("rechaza imágenes de más de 10 MB", () => {
    renderEn(CrearProducto);
    const grande = new File(["x"], "grande.png", { type: "image/png" });
    Object.defineProperty(grande, "size", { value: 11 * 1024 * 1024 });
    subirImagen(grande);
    expect(screen.getByText("La imagen debe pesar máximo 10 MB")).toBeInTheDocument();
  });

  test("al elegir una imagen válida muestra su nombre", () => {
    renderEn(CrearProducto);
    subirImagen(imagenPng());
    expect(screen.getByText("Imagen seleccionada: nuevo.png")).toBeInTheDocument();
  });

  test("la vista previa refleja el nombre y el precio que se escriben", () => {
    renderEn(CrearProducto);
    llenarFormulario({ Nombre_producto: "Café Vista", Precio: "18000" });
    const previa = document.querySelector(".vista-previa");
    expect(within(previa).getByText("Café Vista")).toBeInTheDocument();
    expect(within(previa).getByText(`$${formato(18000)}`)).toBeInTheDocument();
  });

  test("sube la imagen primero y luego crea el producto con la ruta devuelta", async () => {
    axios.post
      .mockResolvedValueOnce({ data: { path: "uuid-123.png" } }) // /imagen
      .mockResolvedValueOnce({ data: { message: "Producto creado correctamente", id: 9 } });
    renderEn(CrearProducto);
    llenarFormulario();
    const archivo = imagenPng();
    subirImagen(archivo);

    enviarFormulario("Crear Producto");

    expect(await screen.findByText("Producto creado correctamente")).toBeInTheDocument();
    expect(axios.post).toHaveBeenNthCalledWith(1, "http://localhost:3000/api/productos/imagen", archivo, {
      headers: { Authorization: "Bearer token-admin", "Content-Type": "image/png" },
    });
    expect(axios.post).toHaveBeenNthCalledWith(
      2,
      "http://localhost:3000/api/productos",
      expect.objectContaining({
        Nombre_producto: "Café Nuevo",
        Categoria: "Tostado",
        Precio: 25000,
        Stock: 10,
        imagen: "uuid-123.png",
      }),
      { headers: { Authorization: "Bearer token-admin" } }
    );
  });

  test("si el servidor rechaza el producto muestra su mensaje", async () => {
    axios.post
      .mockResolvedValueOnce({ data: { path: "uuid-123.png" } })
      .mockRejectedValueOnce({ response: { status: 400, data: { message: "El precio debe ser mayor a 0" } } });
    renderEn(CrearProducto);
    llenarFormulario();
    subirImagen(imagenPng());

    enviarFormulario("Crear Producto");

    expect(await screen.findByText("El precio debe ser mayor a 0")).toBeInTheDocument();
  });

  test("'Limpiar' vacía el formulario y los mensajes", () => {
    renderEn(CrearProducto);
    llenarFormulario({ Nombre_producto: "   " });
    enviarFormulario("Crear Producto");
    expect(screen.getByText("El nombre del producto es obligatorio")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));

    expect(campo("Nombre_producto")).toHaveValue("");
    expect(campo("Precio")).toHaveValue(null);
    expect(screen.queryByText("El nombre del producto es obligatorio")).not.toBeInTheDocument();
  });
});

// ------------------------------------------------------------------
describe("Actualizar producto", () => {
  const abrirEdicion = async (nombre = "Café Geisha") => {
    renderEn(ActualizarProducto);
    await screen.findByText("ACTUALIZAR PRODUCTOS");
    fireEvent.click(screen.getByText(nombre));
  };

  test("lista los productos y pide seleccionar uno para editar", async () => {
    renderEn(ActualizarProducto);
    await screen.findByText("ACTUALIZAR PRODUCTOS");
    expect(screen.getByText("Café Geisha")).toBeInTheDocument();
    expect(screen.getByText("Café Bourbon")).toBeInTheDocument();
    expect(screen.getByText("Selecciona un producto de la lista para editarlo")).toBeInTheDocument();
  });

  test("al seleccionar un producto precarga sus datos en el formulario", async () => {
    await abrirEdicion();
    expect(campo("Nombre_producto")).toHaveValue("Café Geisha");
    expect(campo("Descripcion")).toHaveValue("Café de origen");
    expect(campo("Categoria")).toHaveValue("Fino");
    expect(campo("Precio")).toHaveValue(40000);
    expect(campo("Stock")).toHaveValue(25);
    expect(campo("imagen")).toHaveValue("geisha.jpg");
  });

  test("'Actualizar Producto' envía el PUT con los datos modificados y el token", async () => {
    axios.put.mockResolvedValue({ data: {} });
    await abrirEdicion();

    fireEvent.change(campo("Precio"), { target: { name: "Precio", value: "42000" } });
    fireEvent.change(campo("Stock"), { target: { name: "Stock", value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Actualizar Producto" }));

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        "http://localhost:3000/api/productos/1",
        expect.objectContaining({ Nombre_producto: "Café Geisha", Precio: "42000", Stock: "30" }),
        { headers: { Authorization: "Bearer token-admin" } }
      )
    );
  });

  test("tras actualizar muestra la confirmación y vuelve a cargar la lista", async () => {
    axios.put.mockResolvedValue({ data: {} });
    await abrirEdicion();
    const consultasAntes = axios.get.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Actualizar Producto" }));

    expect(await screen.findByText("Producto actualizado correctamente")).toBeInTheDocument();
    expect(axios.get.mock.calls.length).toBe(consultasAntes + 1);
  });

  test("si el servidor rechaza la actualización muestra su mensaje", async () => {
    axios.put.mockRejectedValue({ response: { status: 404, data: { message: "Producto no encontrado" } } });
    await abrirEdicion();

    fireEvent.click(screen.getByRole("button", { name: "Actualizar Producto" }));

    expect(await screen.findByText("Producto no encontrado")).toBeInTheDocument();
  });

  test("'Cancelar' cierra el formulario de edición", async () => {
    await abrirEdicion();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("Selecciona un producto de la lista para editarlo")).toBeInTheDocument();
  });

  test("si falla la carga de productos muestra 'Error al cargar los productos'", async () => {
    axios.get.mockRejectedValue(new Error("fallo"));
    renderEn(ActualizarProducto);
    expect(await screen.findByText("Error al cargar los productos")).toBeInTheDocument();
  });
});

// ------------------------------------------------------------------
describe("Habilitar e inhabilitar productos", () => {
  const renderInhabilitar = async () => {
    renderEn(InhabilitarProducto);
    await screen.findByText("GESTIÓN DE PRODUCTOS");
  };

  test("muestra las estadísticas de productos activos, inhabilitados y total", async () => {
    await renderInhabilitar();
    const valor = (etiqueta) => screen.getByText(etiqueta).previousSibling;
    expect(valor("Productos Activos")).toHaveTextContent("2");
    expect(valor("Productos Inhabilitados")).toHaveTextContent("1");
    expect(valor("Total Productos")).toHaveTextContent("3");
  });

  test("cada producto muestra su estado y el botón que corresponde", async () => {
    await renderInhabilitar();
    const activo = screen.getByText("Café Geisha").closest("tr");
    expect(within(activo).getByText("Activo")).toBeInTheDocument();
    expect(within(activo).getByRole("button", { name: "Inhabilitar" })).toBeInTheDocument();

    const inactivo = screen.getByText("Café Antiguo").closest("tr");
    expect(within(inactivo).getByText("Inhabilitado")).toBeInTheDocument();
    expect(within(inactivo).getByRole("button", { name: "Habilitar" })).toBeInTheDocument();
  });

  test("el filtro 'Activos' muestra solo los productos activos", async () => {
    await renderInhabilitar();
    fireEvent.click(screen.getByRole("button", { name: "Activos" }));
    expect(screen.getByText("Café Geisha")).toBeInTheDocument();
    expect(screen.queryByText("Café Antiguo")).not.toBeInTheDocument();
  });

  test("el filtro 'Inhabilitados' muestra solo los productos inhabilitados", async () => {
    await renderInhabilitar();
    fireEvent.click(screen.getByRole("button", { name: "Inhabilitados" }));
    expect(screen.getByText("Café Antiguo")).toBeInTheDocument();
    expect(screen.queryByText("Café Geisha")).not.toBeInTheDocument();
  });

  test("'Inhabilitar' pide confirmación y envía el PATCH con el token", async () => {
    axios.patch.mockResolvedValue({ data: {} });
    await renderInhabilitar();

    fireEvent.click(within(screen.getByText("Café Geisha").closest("tr")).getByRole("button", { name: "Inhabilitar" }));

    expect(window.confirm).toHaveBeenCalledWith('¿Estás seguro de que deseas INHABILITAR el producto "Café Geisha"?');
    await waitFor(() =>
      expect(axios.patch).toHaveBeenCalledWith(
        "http://localhost:3000/api/productos/1/inhabilitar",
        {},
        { headers: { Authorization: "Bearer token-admin" } }
      )
    );
    expect(await screen.findByText('Producto "Café Geisha" inhabilitado correctamente')).toBeInTheDocument();
  });

  test("'Habilitar' pide confirmación y envía el PATCH con el token", async () => {
    axios.patch.mockResolvedValue({ data: {} });
    await renderInhabilitar();

    fireEvent.click(within(screen.getByText("Café Antiguo").closest("tr")).getByRole("button", { name: "Habilitar" }));

    await waitFor(() =>
      expect(axios.patch).toHaveBeenCalledWith(
        "http://localhost:3000/api/productos/3/habilitar",
        {},
        { headers: { Authorization: "Bearer token-admin" } }
      )
    );
    expect(await screen.findByText('Producto "Café Antiguo" habilitado correctamente')).toBeInTheDocument();
  });

  test("si el administrador cancela la confirmación no se modifica el producto", async () => {
    window.confirm.mockReturnValue(false);
    await renderInhabilitar();

    fireEvent.click(within(screen.getByText("Café Geisha").closest("tr")).getByRole("button", { name: "Inhabilitar" }));

    expect(axios.patch).not.toHaveBeenCalled();
  });

  test("si falla el cambio de estado muestra 'Error al inhabilitar el producto'", async () => {
    axios.patch.mockRejectedValue(new Error("fallo"));
    await renderInhabilitar();

    fireEvent.click(within(screen.getByText("Café Geisha").closest("tr")).getByRole("button", { name: "Inhabilitar" }));

    expect(await screen.findByText("Error al inhabilitar el producto")).toBeInTheDocument();
  });
});
