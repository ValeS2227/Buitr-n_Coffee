jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
  rpc: jest.fn(),
}));

const supabase = require("../config/supabaseClient");
const { cancelarPedidosVencidos } = require("../routes/cancelarPedidos");
// Simula la cadena: from().select().eq().eq().lt()
const mockSelect = (result) => {
  const lt = jest.fn().mockResolvedValue(result);
  const eqPagado = jest.fn().mockReturnValue({ lt });
  const eqEstado = jest.fn().mockReturnValue({ eq: eqPagado });
  const select = jest.fn().mockReturnValue({ eq: eqEstado });
  const update = jest.fn();

  supabase.from.mockReturnValue({ select, update });
  return { select, eqEstado, eqPagado, lt, update };
};

describe("cancelarPedidosVencidos - consulta de pedidos vencidos", () => {
  let logSpy, errorSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  test("consulta pedidos Pendiente, no pagados y con fecha_limite vencida", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-11-25T12:00:00.000Z"));
    const q = mockSelect({ data: [], error: null });

    await cancelarPedidosVencidos();

    expect(supabase.from).toHaveBeenCalledWith("pedido");
    expect(q.select).toHaveBeenCalledWith("id, detalle_pedido(id_producto, cantidad)");
    expect(q.eqEstado).toHaveBeenCalledWith("estado", "Pendiente");
    expect(q.eqPagado).toHaveBeenCalledWith("pagado", false);
    expect(q.lt).toHaveBeenCalledWith("fecha_limite", "2026-11-25T12:00:00.000Z");
  });

  test("no hace nada si no hay pedidos vencidos", async () => {
    const q = mockSelect({ data: [], error: null });

    await cancelarPedidosVencidos();

    expect(q.update).not.toHaveBeenCalled();
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith("No hay pedidos vencidos");
  });

  test("no hace nada si data es null", async () => {
    const q = mockSelect({ data: null, error: null });

    await cancelarPedidosVencidos();

    expect(q.update).not.toHaveBeenCalled();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  test("si la consulta falla, registra el error y no cancela nada", async () => {
    const q = mockSelect({ data: null, error: { message: "fallo" } });

    await cancelarPedidosVencidos();

    expect(errorSpy).toHaveBeenCalledWith("Error:", { message: "fallo" });
    expect(q.update).not.toHaveBeenCalled();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  test("captura errores inesperados sin lanzar excepción", async () => {
    supabase.from.mockImplementation(() => {
      throw new Error("boom");
    });

    await expect(cancelarPedidosVencidos()).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledWith("Error inesperado:", expect.any(Error));
  });
});