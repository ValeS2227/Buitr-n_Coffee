import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import axios from "axios";
import Login from "./Login";

vi.mock("axios");
vi.mock("../config.js", () => ({ API_URL: "http://api.test" }));

// Renderiza Login con rutas "falsas" de destino, así comprobamos
// a qué pantalla navega realmente según el rol.
function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<h1>Panel de administración</h1>} />
        <Route path="/catalogo" element={<h1>Catálogo de productos</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

async function iniciarSesion(correo = "admin@test.com", clave = "secreta1") {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Correo"), correo);
  await user.type(screen.getByLabelText("Contraseña"), clave);
  await user.click(screen.getByRole("button", { name: /iniciar sesión/i }));
}

const respuestaLogin = (ID_Rol) => ({
  data: {
    token: "jwt-de-prueba",
    usuario: {
      ID_Usuario: 1,
      Nombre_usuario: "Admin",
      Correo: "admin@test.com",
      ID_Rol,
    },
  },
});

// Vitest no limpia el DOM solo (a menos que uses `globals: true`)
afterEach(() => cleanup());

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Login: acceso al panel de administrador", () => {
  it("un administrador (ID_Rol 2) entra al panel /admin", async () => {
    axios.post.mockResolvedValue(respuestaLogin(2));
    renderLogin();

    await iniciarSesion();

    expect(await screen.findByText("Panel de administración")).toBeInTheDocument();
    expect(screen.queryByText("Catálogo de productos")).not.toBeInTheDocument();
  });

  it("guarda la sesión normal y la sesión de administrador en localStorage", async () => {
    axios.post.mockResolvedValue(respuestaLogin(2));
    renderLogin();

    await iniciarSesion();
    await screen.findByText("Panel de administración");

    const usuario = respuestaLogin(2).data.usuario;
    expect(localStorage.getItem("token")).toBe("jwt-de-prueba");
    expect(JSON.parse(localStorage.getItem("usuario"))).toEqual(usuario);
    expect(localStorage.getItem("adminToken")).toBe("jwt-de-prueba");
    expect(JSON.parse(localStorage.getItem("adminData"))).toEqual(usuario);
  });

  it("también da acceso si el rol llega como texto ('2')", async () => {
    axios.post.mockResolvedValue(respuestaLogin("2"));
    renderLogin();

    await iniciarSesion();

    expect(await screen.findByText("Panel de administración")).toBeInTheDocument();
    expect(localStorage.getItem("adminToken")).toBe("jwt-de-prueba");
  });

  it("envía el correo normalizado (sin espacios y en minúsculas) al endpoint de login", async () => {
    axios.post.mockResolvedValue(respuestaLogin(2));
    renderLogin();

    await iniciarSesion("  ADMIN@Test.com ", "secreta1");
    await screen.findByText("Panel de administración");

    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(axios.post).toHaveBeenCalledWith("http://api.test/api/auth/login", {
      Correo: "admin@test.com",
      Clave: "secreta1",
    });
  });

  it("un usuario normal (ID_Rol 1) NO accede al panel: va al catálogo y no se guarda adminToken", async () => {
    axios.post.mockResolvedValue(respuestaLogin(1));
    renderLogin();

    await iniciarSesion("cliente@test.com");

    expect(await screen.findByText("Catálogo de productos")).toBeInTheDocument();
    expect(screen.queryByText("Panel de administración")).not.toBeInTheDocument();

    expect(localStorage.getItem("token")).toBe("jwt-de-prueba");
    expect(localStorage.getItem("adminToken")).toBeNull();
    expect(localStorage.getItem("adminData")).toBeNull();
  });

  it("un login fallido NO da acceso: muestra el error, se queda en el login y no guarda sesión", async () => {
    axios.post.mockRejectedValue({
      response: { data: { message: "Correo o contraseña incorrectos" } },
    });
    renderLogin();

    await iniciarSesion("admin@test.com", "mala");

    expect(await screen.findByText("Correo o contraseña incorrectos")).toBeInTheDocument();
    expect(screen.queryByText("Panel de administración")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeInTheDocument();

    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("adminToken")).toBeNull();
  });

  it("muestra un mensaje por defecto si el servidor no responde", async () => {
    axios.post.mockRejectedValue(new Error("Network Error"));
    renderLogin();

    await iniciarSesion();

    expect(await screen.findByText("Correo o contraseña incorrectos")).toBeInTheDocument();
    expect(localStorage.getItem("adminToken")).toBeNull();
  });

  it("deshabilita el botón y muestra 'Iniciando sesión...' mientras espera la respuesta", async () => {
    let resolver;
    axios.post.mockReturnValue(new Promise((res) => (resolver = res)));
    renderLogin();

    await iniciarSesion();

    const boton = await screen.findByRole("button", { name: /iniciando sesión/i });
    expect(boton).toBeDisabled();

    resolver(respuestaLogin(2));
    await waitFor(() => expect(screen.getByText("Panel de administración")).toBeInTheDocument());
  });
});
