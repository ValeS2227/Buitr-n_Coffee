import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RegistroScreen from "./Registro";

// VerificacionScreen es otro componente: se reemplaza por una versión simple
// que expone sus props como botones, para probar solo la lógica de Registro.
vi.mock("./VerificacionScreen", async () => {
  const React = await import("react");
  return {
    default: function VerificacionMock(props) {
      const [resultado, setResultado] = React.useState("");
      return React.createElement(
        "div",
        null,
        React.createElement("p", null, `Verificación para ${props.email}`),
        React.createElement("p", null, `esRecuperacion: ${String(props.esRecuperacion)}`),
        React.createElement(
          "button",
          {
            onClick: async () => {
              try {
                await props.onVerificar("123456");
                setResultado("verificado");
                props.onExito?.();
              } catch (e) {
                setResultado(`error: ${e.message}`);
              }
            },
          },
          "Confirmar código"
        ),
        React.createElement("button", { onClick: () => props.onReenviar() }, "Reenviar código"),
        React.createElement("button", { onClick: props.onVolver }, "Volver al formulario"),
        React.createElement("p", null, resultado)
      );
    },
  };
});

const valido = {
  nombre: "Ana",
  apellido: "Gomez",
  documento: "1023456789",
  correo: "ana@test.com",
  direccion: "Calle 1 # 2-3",
  telefono: "3101234567",
  clave: "secreta123",
};

const placeholders = {
  nombre: "Escriba su nombre",
  apellido: "Escriba su apellido",
  documento: "Ej: 1023456789",
  correo: "Correo",
  direccion: "Dirección",
  telefono: "Ej: 3101234567",
  clave: "Ingrese una contraseña",
};

const campo = (nombre) => screen.getByPlaceholderText(placeholders[nombre]);

function llenar(overrides = {}) {
  Object.entries({ ...valido, ...overrides }).forEach(([k, v]) => {
    fireEvent.change(campo(k), { target: { value: v } });
  });
}

const enviar = () => fireEvent.click(screen.getByRole("button", { name: "REGISTRARSE" }));

function renderRegistro(props = {}) {
  const handlers = {
    onEnviarCodigo: vi.fn().mockResolvedValue(undefined),
    onRegistrar: vi.fn().mockResolvedValue(undefined),
    onVerificar: vi.fn().mockResolvedValue(undefined),
    onReenviarCodigo: vi.fn().mockResolvedValue(undefined),
    onVolverLogin: vi.fn(),
    onVerificacionExitosa: vi.fn(),
    ...props,
  };
  return { handlers, ...render(<RegistroScreen {...handlers} />) };
}

// Llega hasta la pantalla de verificación (código enviado)
async function irAVerificacion(props = {}) {
  const r = renderRegistro(props);
  llenar();
  enviar();
  await screen.findByText(/Verificación para/);
  return r;
}

// Vitest no limpia el DOM solo (a menos que uses `globals: true`)
afterEach(() => cleanup());
beforeEach(() => vi.clearAllMocks());

describe("Registro: formulario", () => {
  it("muestra los campos y el botón REGISTRARSE", () => {
    renderRegistro();

    expect(screen.getByText("CREAR CUENTA")).toBeInTheDocument();
    Object.keys(placeholders).forEach((k) => expect(campo(k)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "REGISTRARSE" })).toBeInTheDocument();
  });

  it("la flecha de regreso llama a onVolverLogin", () => {
    const { handlers } = renderRegistro();

    fireEvent.click(screen.getByRole("button", { name: "Volver" }));

    expect(handlers.onVolverLogin).toHaveBeenCalledTimes(1);
  });

  it("nombre y apellido solo aceptan letras y espacios", () => {
    renderRegistro();

    fireEvent.change(campo("nombre"), { target: { value: "Ana123 María!" } });
    fireEvent.change(campo("apellido"), { target: { value: "Gó#mez 9" } });

    expect(campo("nombre")).toHaveValue("Ana María");
    expect(campo("apellido")).toHaveValue("Gómez ");
  });

  it("documento y teléfono solo aceptan dígitos", () => {
    renderRegistro();

    fireEvent.change(campo("documento"), { target: { value: "10a2-3" } });
    fireEvent.change(campo("telefono"), { target: { value: "310 abc 12" } });

    expect(campo("documento")).toHaveValue("1023");
    expect(campo("telefono")).toHaveValue("31012");
  });

  it("limita el documento a 11 dígitos y el teléfono a 10", async () => {
    const user = userEvent.setup();
    renderRegistro();

    await user.type(campo("documento"), "123456789012345");
    await user.type(campo("telefono"), "31012345678999");

    expect(campo("documento")).toHaveValue("12345678901");
    expect(campo("telefono")).toHaveValue("3101234567");
  });

  it("el ojo muestra y oculta la contraseña", () => {
    renderRegistro();
    expect(campo("clave")).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(campo("clave")).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(campo("clave")).toHaveAttribute("type", "password");
  });
});

describe("Registro: validaciones (no se envía el código)", () => {
  it.each([
    ["nombre", "Por favor, complete su nombre verdadero"],
    ["apellido", "Por favor, complete su nombre verdadero"],
    ["documento", "El documento es obligatorio"],
    ["correo", "El correo es obligatorio"],
    ["direccion", "La dirección es obligatorio"],
    ["telefono", "El teléfono es obligatorio"],
    ["clave", "La contraseña es obligatoria"],
  ])("muestra error si falta %s", (campoVacio, mensaje) => {
    const { handlers } = renderRegistro();

    llenar({ [campoVacio]: "" });
    enviar();

    expect(screen.getByText(mensaje)).toBeInTheDocument();
    expect(handlers.onEnviarCodigo).not.toHaveBeenCalled();
  });

  it.each([
    ["nombre de menos de 3 letras", { nombre: "Al" }],
    ["apellido de menos de 3 letras", { apellido: "Go" }],
  ])("muestra error con %s", (_n, override) => {
    const { handlers } = renderRegistro();

    llenar(override);
    enviar();

    expect(
      screen.getByText("Por favor, complete su nombre verdadero (solo letras, mín. 3 caracteres)")
    ).toBeInTheDocument();
    expect(handlers.onEnviarCodigo).not.toHaveBeenCalled();
  });

  it("muestra error con un correo sin dominio válido", () => {
    const { handlers } = renderRegistro();

    llenar({ correo: "ana@test" });
    enviar();

    expect(screen.getByText("Ingresa un correo electrónico válido")).toBeInTheDocument();
    expect(handlers.onEnviarCodigo).not.toHaveBeenCalled();
  });

  it("muestra error si la contraseña tiene menos de 8 caracteres", () => {
    const { handlers } = renderRegistro();

    llenar({ clave: "1234567" });
    enviar();

    expect(screen.getByText("La contraseña debe tener al menos 8 caracteres")).toBeInTheDocument();
    expect(handlers.onEnviarCodigo).not.toHaveBeenCalled();
  });

  it("el mensaje de error desaparece a los 3.5 segundos", () => {
    vi.useFakeTimers();
    try {
      renderRegistro();
      llenar({ documento: "" });
      enviar();
      expect(screen.getByText("El documento es obligatorio")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(3500);
      });

      expect(screen.queryByText("El documento es obligatorio")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Registro: envío del código", () => {
  it("envía el código al correo y muestra la pantalla de verificación", async () => {
    const { handlers } = renderRegistro();

    llenar();
    enviar();

    expect(await screen.findByText("Verificación para ana@test.com")).toBeInTheDocument();
    expect(screen.getByText("esRecuperacion: false")).toBeInTheDocument();
    expect(handlers.onEnviarCodigo).toHaveBeenCalledTimes(1);
    expect(handlers.onEnviarCodigo).toHaveBeenCalledWith("ana@test.com");
    expect(screen.queryByText("CREAR CUENTA")).not.toBeInTheDocument();
  });

  it("todavía NO crea la cuenta al enviar el código", async () => {
    const { handlers } = await irAVerificacion();

    expect(handlers.onRegistrar).not.toHaveBeenCalled();
  });

  it("muestra el error (sin el prefijo 'Exception:') si falla el envío del código", async () => {
    const { handlers } = renderRegistro({
      onEnviarCodigo: vi.fn().mockRejectedValue(new Error("Exception: El correo ya está registrado")),
    });

    llenar();
    enviar();

    expect(await screen.findByText("El correo ya está registrado")).toBeInTheDocument();
    expect(screen.queryByText(/Verificación para/)).not.toBeInTheDocument();
    expect(handlers.onRegistrar).not.toHaveBeenCalled();
  });

  it("muestra un error si no se pasó la función onEnviarCodigo", async () => {
    renderRegistro({ onEnviarCodigo: undefined });

    llenar();
    enviar();

    expect(
      await screen.findByText("No está disponible el envío del código de verificación.")
    ).toBeInTheDocument();
  });

  it("deshabilita el botón mientras se envía el código", () => {
    const { container } = renderRegistro({ onEnviarCodigo: vi.fn(() => new Promise(() => {})) });

    llenar();
    enviar();

    expect(container.querySelector('button[type="submit"]')).toBeDisabled();
  });
});

describe("Registro: verificación del código y creación de la cuenta", () => {
  it("verifica el código, crea la cuenta con los datos limpios y avisa el éxito", async () => {
    const { handlers } = renderRegistro();
    llenar({ nombre: "  Ana ", apellido: " Gomez  ", direccion: "  Calle 1 # 2-3 ", clave: "  secreta123 " });
    enviar();
    await screen.findByText(/Verificación para/);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar código" }));

    expect(await screen.findByText("verificado")).toBeInTheDocument();

    expect(handlers.onVerificar).toHaveBeenCalledWith("123456", "ana@test.com");
    expect(handlers.onRegistrar).toHaveBeenCalledWith({
      nombreUsuario: "Ana",
      apellido: "Gomez",
      documento: "1023456789",
      correo: "ana@test.com",
      clave: "secreta123",
      telefono: "3101234567",
      direccion: "Calle 1 # 2-3",
    });
    expect(handlers.onVerificacionExitosa).toHaveBeenCalledTimes(1);
  });

  it("verifica el código ANTES de crear la cuenta", async () => {
    const orden = [];
    const { handlers } = await irAVerificacion({
      onVerificar: vi.fn(async () => orden.push("verificar")),
      onRegistrar: vi.fn(async () => orden.push("registrar")),
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirmar código" }));
    await screen.findByText("verificado");

    expect(orden).toEqual(["verificar", "registrar"]);
    expect(handlers.onVerificacionExitosa).toHaveBeenCalled();
  });

  it("no crea la cuenta si el código es incorrecto", async () => {
    const { handlers } = await irAVerificacion({
      onVerificar: vi.fn().mockRejectedValue(new Error("Código incorrecto")),
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirmar código" }));

    expect(await screen.findByText("error: Código incorrecto")).toBeInTheDocument();
    expect(handlers.onRegistrar).not.toHaveBeenCalled();
    expect(handlers.onVerificacionExitosa).not.toHaveBeenCalled();
  });

  it("no avisa el éxito si falla la creación de la cuenta", async () => {
    const { handlers } = await irAVerificacion({
      onRegistrar: vi.fn().mockRejectedValue(new Error("No se pudo crear el perfil")),
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirmar código" }));

    expect(await screen.findByText("error: No se pudo crear el perfil")).toBeInTheDocument();
    expect(handlers.onVerificacionExitosa).not.toHaveBeenCalled();
  });

  it("falla con un mensaje claro si no se pasaron onVerificar / onRegistrar", async () => {
    await irAVerificacion({ onVerificar: undefined, onRegistrar: undefined });

    fireEvent.click(screen.getByRole("button", { name: "Confirmar código" }));

    expect(
      await screen.findByText("error: No está disponible la verificación del registro.")
    ).toBeInTheDocument();
  });

  it("reenviar el código usa el correo del formulario", async () => {
    const { handlers } = await irAVerificacion();

    fireEvent.click(screen.getByRole("button", { name: "Reenviar código" }));

    expect(handlers.onReenviarCodigo).toHaveBeenCalledWith("ana@test.com");
  });

  it("volver regresa al formulario conservando lo que se escribió", async () => {
    await irAVerificacion();

    fireEvent.click(screen.getByRole("button", { name: "Volver al formulario" }));

    expect(screen.getByText("CREAR CUENTA")).toBeInTheDocument();
    expect(campo("nombre")).toHaveValue("Ana");
    expect(campo("correo")).toHaveValue("ana@test.com");
    expect(campo("telefono")).toHaveValue("3101234567");
  });
});