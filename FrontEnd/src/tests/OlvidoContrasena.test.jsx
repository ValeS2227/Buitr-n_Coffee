import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import axios from "axios";
import OlvidoContrasena from "./OlvidoContrasena";

vi.mock("axios");
vi.mock("../config.js", () => ({ API_URL: "http://api.test" }));

function renderPagina() {
  return render(
    <MemoryRouter initialEntries={["/olvido-contrasena"]}>
      <Routes>
        <Route path="/olvido-contrasena" element={<OlvidoContrasena />} />
        <Route path="/login" element={<h1>Pantalla de login</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

const errorServidor = (message) => ({ response: { data: { message } } });

// Helpers para avanzar por los 3 pasos
async function pasoUno(user, correo = "ana@test.com") {
  await user.type(screen.getByPlaceholderText("tu@email.com"), correo);
  await user.click(screen.getByRole("button", { name: "Enviar código" }));
}
async function pasoDos(user, codigo = "123456") {
  await user.type(await screen.findByPlaceholderText("Código"), codigo);
  await user.click(screen.getByRole("button", { name: "Verificar código" }));
}

// Vitest no limpia el DOM solo (a menos que uses `globals: true`)
afterEach(() => cleanup());

beforeEach(() => {
  vi.resetAllMocks();
});

describe("OlvidoContrasena: paso 1 (solicitar código)", () => {
  it("empieza pidiendo el correo", () => {
    renderPagina();

    expect(screen.getByText("¿Olvidaste tu contraseña?")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("tu@email.com")).toBeInTheDocument();
  });

  it("envía el correo al backend y pasa al paso 2", async () => {
    axios.post.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    renderPagina();

    await pasoUno(user);

    expect(axios.post).toHaveBeenCalledWith("http://api.test/api/auth/olvido-contrasena", {
      Correo: "ana@test.com",
    });
    expect(await screen.findByText("Ingresa el código de 6 dígitos")).toBeInTheDocument();
    expect(screen.getByText("Código enviado a tu correo")).toBeInTheDocument();
  });

  it("muestra el mensaje del servidor y se queda en el paso 1 si falla", async () => {
    axios.post.mockRejectedValue(errorServidor("No existe una cuenta activa con este correo"));
    const user = userEvent.setup();
    renderPagina();

    await pasoUno(user, "nadie@test.com");

    expect(await screen.findByText("No existe una cuenta activa con este correo")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("tu@email.com")).toBeInTheDocument();
    expect(screen.queryByText("Ingresa el código de 6 dígitos")).not.toBeInTheDocument();
  });

  it("muestra 'Error' si el servidor no responde", async () => {
    axios.post.mockRejectedValue(new Error("Network Error"));
    const user = userEvent.setup();
    renderPagina();

    await pasoUno(user);

    expect(await screen.findByText("Error")).toBeInTheDocument();
  });
});

describe("OlvidoContrasena: paso 2 (verificar código)", () => {
  async function irAlPaso2(user) {
    axios.post.mockResolvedValueOnce({ data: {} });
    await pasoUno(user);
    await screen.findByText("Ingresa el código de 6 dígitos");
  }

  it("limita el código a 6 caracteres", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso2(user);

    await user.type(screen.getByPlaceholderText("Código"), "12345678");

    expect(screen.getByPlaceholderText("Código")).toHaveValue("123456");
  });

  it("verifica el código (correo + codigo) y pasa al paso 3", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso2(user);

    axios.post.mockResolvedValueOnce({ data: {} });
    await pasoDos(user, "123456");

    expect(axios.post).toHaveBeenLastCalledWith("http://api.test/api/auth/verificar-codigo", {
      Correo: "ana@test.com",
      codigo: "123456",
    });
    expect(await screen.findByText("Ingresa tu nueva contraseña")).toBeInTheDocument();
  });

  it("muestra el error y no avanza si el código es incorrecto", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso2(user);

    axios.post.mockRejectedValueOnce(errorServidor("Código incorrecto"));
    await pasoDos(user, "000000");

    expect(await screen.findByText("Código incorrecto")).toBeInTheDocument();
    expect(screen.queryByText("Ingresa tu nueva contraseña")).not.toBeInTheDocument();
  });

  it("muestra 'Código incorrecto' por defecto si no hay mensaje del servidor", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso2(user);

    axios.post.mockRejectedValueOnce(new Error("Network Error"));
    await pasoDos(user);

    expect(await screen.findByText("Código incorrecto")).toBeInTheDocument();
  });
});

describe("OlvidoContrasena: paso 3 (nueva contraseña)", () => {
  async function irAlPaso3(user) {
    axios.post.mockResolvedValueOnce({ data: {} }); // olvido-contrasena
    await pasoUno(user);
    axios.post.mockResolvedValueOnce({ data: {} }); // verificar-codigo
    await pasoDos(user, "123456");
    await screen.findByText("Ingresa tu nueva contraseña");
    axios.post.mockClear();
  }

  const escribirClaves = async (user, nueva, confirmar) => {
    await user.type(screen.getByPlaceholderText("Nueva contraseña"), nueva);
    await user.type(screen.getByPlaceholderText("Confirmar contraseña"), confirmar);
    await user.click(screen.getByRole("button", { name: "Restablecer" }));
  };

  it("no llama al backend si las contraseñas no coinciden", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso3(user);

    await escribirClaves(user, "nueva123", "otra1234");

    expect(screen.getByText("Las contraseñas no coinciden")).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("no llama al backend si la contraseña tiene menos de 6 caracteres", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso3(user);

    await escribirClaves(user, "12345", "12345");

    expect(screen.getByText("Mínimo 6 caracteres")).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("restablece la contraseña y redirige al login a los 2 segundos", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso3(user);

    axios.post.mockResolvedValueOnce({ data: {} });
    await escribirClaves(user, "nuevaClave1", "nuevaClave1");

    expect(axios.post).toHaveBeenCalledWith("http://api.test/api/auth/restablecer-contrasena", {
      Correo: "ana@test.com",
      codigo: "123456",
      nuevaClave: "nuevaClave1",
    });
    expect(await screen.findByText("Contraseña actualizada. Redirigiendo...")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Pantalla de login")).toBeInTheDocument(), {
      timeout: 4000,
    });
  }, 10000);

  it("muestra el error del servidor y no redirige si falla", async () => {
    const user = userEvent.setup();
    renderPagina();
    await irAlPaso3(user);

    axios.post.mockRejectedValueOnce(errorServidor("Código inválido o expirado"));
    await escribirClaves(user, "nuevaClave1", "nuevaClave1");

    expect(await screen.findByText("Código inválido o expirado")).toBeInTheDocument();
    expect(screen.queryByText("Pantalla de login")).not.toBeInTheDocument();
  });
});

describe("OlvidoContrasena: navegación", () => {
  it("el botón 'Volver al inicio' lleva al login", async () => {
    const user = userEvent.setup();
    renderPagina();

    await user.click(screen.getByRole("button", { name: /volver al inicio/i }));

    expect(screen.getByText("Pantalla de login")).toBeInTheDocument();
  });
});