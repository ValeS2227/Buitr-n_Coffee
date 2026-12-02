// Ejecutar con: npx jest ResenasProducto.test.jsx --verbose
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import axios from "axios";
import ResenasProducto from "../components/ResenasProducto";

jest.mock("axios");
jest.mock("../config.js", () => ({ API_URL: "http://localhost:3000" }));

const resenasMock = [
  { id: 1, nombre_usuario: "Ana", calificacion: 5, comentario: "Café delicioso", fecha: "2026-11-10T10:00:00.000Z" },
  { id: 2, nombre_usuario: "Luis", calificacion: 3, comentario: "Está bien", fecha: "2026-11-05T10:00:00.000Z" },
];

const simularServidor = ({ resenas = resenasMock, promedio = { promedio: 4, total: 2 } } = {}) => {
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/promedio")) return Promise.resolve({ data: promedio });
    if (url.includes("/api/resenas/producto/")) return Promise.resolve({ data: resenas });
    return Promise.reject(new Error("URL no mockeada: " + url));
  });
};

const renderResenas = async (props = {}) => {
  render(<ResenasProducto productoId={3} {...props} />);
  await screen.findByText("Opiniones de clientes");
};

const iniciarSesion = () => {
  localStorage.setItem("usuario", JSON.stringify({ ID_Usuario: 7, Nombre_usuario: "Ana" }));
  localStorage.setItem("token", "token-falso");
};

const escribirComentario = (texto) =>
  fireEvent.change(screen.getByPlaceholderText("Cuéntanos tu experiencia..."), {
    target: { value: texto },
  });

// fireEvent.submit evita la validación nativa del navegador (campo required)
// para poder probar las validaciones propias del componente.
const enviarFormulario = () =>
  fireEvent.submit(screen.getByRole("button", { name: /Envia tu reseña|Enviando/ }).closest("form"));

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  simularServidor();
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("Reseñas: visualización", () => {
  test("muestra 'Cargando reseñas...' mientras llega la respuesta", () => {
    axios.get.mockReturnValue(new Promise(() => {}));
    render(<ResenasProducto productoId={3} />);
    expect(screen.getByText("Cargando reseñas...")).toBeInTheDocument();
  });

  test("consulta las reseñas y el promedio del producto", async () => {
    await renderResenas();
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/resenas/producto/3");
    expect(axios.get).toHaveBeenCalledWith("http://localhost:3000/api/resenas/producto/3/promedio");
  });

  test("muestra el promedio con un decimal y el total de reseñas", async () => {
    simularServidor({ promedio: { promedio: 4.5, total: 12 } });
    await renderResenas();
    expect(screen.getByText("4.5")).toBeInTheDocument();
    expect(screen.getByText("(12 reseñas)")).toBeInTheDocument();
  });

  test("pinta las estrellas llenas según el promedio redondeado", async () => {
    simularServidor({ promedio: { promedio: 4, total: 2 } });
    await renderResenas();
    const estrellas = document.querySelector(".estrellas-promedio");
    expect(estrellas.querySelectorAll(".estrella-llena")).toHaveLength(4);
    expect(estrellas.querySelectorAll(".estrella-vacia")).toHaveLength(1);
  });

  test("lista cada reseña con el nombre del autor y su comentario", async () => {
    await renderResenas();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText("Café delicioso")).toBeInTheDocument();
    expect(screen.getByText("Luis")).toBeInTheDocument();
    expect(screen.getByText("Está bien")).toBeInTheDocument();
  });

  test("sin reseñas muestra 'Sé el primero en dejar una reseña'", async () => {
    simularServidor({ resenas: [], promedio: { promedio: 0, total: 0 } });
    await renderResenas();
    expect(screen.getByText("Sé el primero en dejar una reseña")).toBeInTheDocument();
  });

  test("informa el promedio al componente padre mediante onCalificacionActualizada", async () => {
    const onCalificacionActualizada = jest.fn();
    await renderResenas({ onCalificacionActualizada });
    await waitFor(() => expect(onCalificacionActualizada).toHaveBeenCalledWith(4, 2));
  });

  test("el formulario ofrece las 5 calificaciones y 5 estrellas por defecto", async () => {
    await renderResenas();
    expect(screen.getAllByRole("option")).toHaveLength(5);
    expect(screen.getByRole("combobox")).toHaveValue("5");
  });
});

describe("Reseñas: enviar una reseña", () => {
  test("sin sesión avisa que debe iniciar sesión y no envía nada", async () => {
    await renderResenas();
    escribirComentario("Muy buen café");
    enviarFormulario();

    expect(await screen.findByText("Debes iniciar sesión para dejar una reseña")).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("no envía un comentario que solo tiene espacios", async () => {
    iniciarSesion();
    await renderResenas();
    escribirComentario("     ");
    enviarFormulario();

    expect(await screen.findByText("Por favor escribe un comentario")).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("muestra una advertencia mientras se escribe una palabra ofensiva", async () => {
    iniciarSesion();
    await renderResenas();
    escribirComentario("Este café es una mierda");

    expect(screen.getByText("Por favor, evita palabras ofensivas en tu reseña.")).toBeInTheDocument();
  });

  test("detecta palabras ofensivas con mayúsculas y tildes", async () => {
    iniciarSesion();
    await renderResenas();
    escribirComentario("Qué IMBÉCIL el empaque");

    expect(screen.getByText("Por favor, evita palabras ofensivas en tu reseña.")).toBeInTheDocument();
  });

  test("la advertencia desaparece al borrar la palabra ofensiva", async () => {
    iniciarSesion();
    await renderResenas();
    escribirComentario("idiota");
    escribirComentario("excelente");

    expect(screen.queryByText("Por favor, evita palabras ofensivas en tu reseña.")).not.toBeInTheDocument();
  });

  test("no envía la reseña si contiene una palabra ofensiva", async () => {
    iniciarSesion();
    await renderResenas();
    escribirComentario("Qué pendejo el vendedor");
    enviarFormulario();

    expect(axios.post).not.toHaveBeenCalled();
  });

  test("envía la reseña con producto, calificación y comentario, y el token", async () => {
    iniciarSesion();
    axios.post.mockResolvedValue({ data: { message: "Reseña enviada, esperando aprobación" } });
    await renderResenas();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "3" } });
    escribirComentario("Un café bastante bueno");
    enviarFormulario();

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        "http://localhost:3000/api/resenas",
        { producto_id: 3, calificacion: 3, comentario: "Un café bastante bueno" },
        { headers: { Authorization: "Bearer token-falso" } }
      )
    );
  });

  test("tras enviar muestra la confirmación y limpia el formulario", async () => {
    iniciarSesion();
    axios.post.mockResolvedValue({ data: {} });
    await renderResenas();

    escribirComentario("Un café bastante bueno");
    enviarFormulario();

    expect(await screen.findByText("Reseña enviada correctamente. Espera aprobación.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Cuéntanos tu experiencia...")).toHaveValue("");
    expect(screen.getByRole("combobox")).toHaveValue("5");
  });

  test("si el servidor rechaza la reseña muestra el mensaje recibido", async () => {
    iniciarSesion();
    axios.post.mockRejectedValue({ response: { data: { message: "La reseña contiene palabras no permitidas" } } });
    await renderResenas();

    escribirComentario("Un café bastante bueno");
    enviarFormulario();

    expect(await screen.findByText("La reseña contiene palabras no permitidas")).toBeInTheDocument();
  });

  test("si falla sin respuesta del servidor muestra un mensaje por defecto", async () => {
    iniciarSesion();
    axios.post.mockRejectedValue(new Error("Network Error"));
    await renderResenas();

    escribirComentario("Un café bastante bueno");
    enviarFormulario();

    expect(await screen.findByText("Error al enviar la reseña")).toBeInTheDocument();
  });

  test("la reseña nueva no aparece en la lista hasta ser aprobada", async () => {
    iniciarSesion();
    axios.post.mockResolvedValue({ data: {} });
    await renderResenas();
    const antes = axios.get.mock.calls.length;

    escribirComentario("Un café bastante bueno");
    enviarFormulario();
    await screen.findByText("Reseña enviada correctamente. Espera aprobación.");

    expect(screen.queryByText("Un café bastante bueno")).not.toBeInTheDocument();
    expect(axios.get.mock.calls.length).toBe(antes); // no recarga la lista
  });
});
