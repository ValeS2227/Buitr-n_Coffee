jest.mock("../config/supabaseClient", () => ({
  from: jest.fn(),
  rpc: jest.fn(),
}));

const supabase = require("../config/supabaseClient");
const { cancelarPedidosVencidos } = require("../routes/cancelarPedidos");

// La consulta devuelve los pedidos; el update devuelve un resultado por pedido
const mockPedidos = (pedidos, updateResults = []) => {
  const lt = jest.fn().mockResolvedValue({ data: pedidos, error: null });
  const eqPagado = jest.fn().mockReturnValue({ lt });
  const eqEstado = jest.fn().mockReturnValue({ eq: eqPagado });
  const select = jest.fn().mockReturnValue({ eq: eqEstado });

  const eqId = jest.fn();
  updateResults.forEach((r) => eqId.mockResolvedValueOnce(r));
  eqId.mockResolvedValue({ error: null });
  const update = jest.fn().mockReturnValue({ eq: eqId });

  supabase.from.mockReturnValue({ select, update });
  return { update, eqId };
};

describe("cancelarPedidosVencidos - cancelación y devolución de stock", () => {
  let logSpy, errorSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    supabase.rpc.mockResolvedValue({ error: null });
    logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  test("cancela cada pedido y devuelve el stock de todos sus productos", async () => {
    const q = mockPedidos([
      {
        id: 1,
        detalle_pedido: [
          { id_producto: 10, cantidad: 2 },
          { id_producto: 11, cantidad: 5 },
        ],
      },
      { id: 2, detalle_pedido: [{ id_producto: 12, cantidad: 1 }] },
    ]);

    await cancelarPedidosVencidos();

    expect(q.update).toHaveBeenCalledTimes(2);
    expect(q.update).toHaveBeenCalledWith({ estado: "Cancelado" });
    expect(q.eqId).toHaveBeenCalledWith("id", 1);
    expect(q.eqId).toHaveBeenCalledWith("id", 2);

    expect(supabase.rpc).toHaveBeenCalledTimes(3);
    expect(supabase.rpc).toHaveBeenCalledWith("incrementar_stock", {
      p_producto_id: 10,
      p_cantidad: 2,
    });
    expect(supabase.rpc).toHaveBeenCalledWith("incrementar_stock", {
      p_producto_id: 11,
      p_cantidad: 5,
    });
    expect(supabase.rpc).toHaveBeenCalledWith("incrementar_stock", {
      p_producto_id: 12,
      p_cantidad: 1,
    });
    expect(logSpy).toHaveBeenCalledWith("Total: 2 pedidos cancelados");
  });

  test("si falla cancelar un pedido, no devuelve su stock y sigue con el siguiente", async () => {
    mockPedidos(
      [
        { id: 1, detalle_pedido: [{ id_producto: 10, cantidad: 2 }] },
        { id: 2, detalle_pedido: [{ id_producto: 12, cantidad: 1 }] },
      ],
      [{ error: { message: "no se pudo" } }, { error: null }]
    );

    await cancelarPedidosVencidos();

    expect(errorSpy).toHaveBeenCalledWith(
      "Error cancelando pedido #1:",
      { message: "no se pudo" }
    );
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith("incrementar_stock", {
      p_producto_id: 12,
      p_cantidad: 1,
    });
  });

  test("si falla devolver stock de un producto, registra el error y continúa", async () => {
    mockPedidos([
      {
        id: 1,
        detalle_pedido: [
          { id_producto: 10, cantidad: 2 },
          { id_producto: 11, cantidad: 5 },
        ],
      },
    ]);
    supabase.rpc
      .mockResolvedValueOnce({ error: { message: "rpc falló" } })
      .mockResolvedValueOnce({ error: null });

    await cancelarPedidosVencidos();

    expect(errorSpy).toHaveBeenCalledWith(
      "Error devolviendo stock del producto 10 (pedido #1):",
      { message: "rpc falló" }
    );
    expect(supabase.rpc).toHaveBeenCalledTimes(2);
  });
});