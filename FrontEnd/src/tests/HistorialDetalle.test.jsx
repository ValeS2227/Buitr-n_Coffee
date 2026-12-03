import { TextEncoder, TextDecoder } from 'node:util';
import { ReadableStream } from 'node:stream/web';

global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
global.ReadableStream = ReadableStream;

import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';

describe('Historial de Pedidos — Detalle y Acciones', () => {
  const mockVerDetalle = jest.fn();
  const mockVolver = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('al hacer clic en "Ver Detalle" se muestra el contenido completo del pedido', () => {
    const pedidos = [
      { ID_Pedido: 'PED-001', Fecha: '2026-11-20', Total: 75000, Estado: 'Entregado' }
    ];
    render(<HistorialPedidos pedidos={pedidos} onVerDetalle={mockVerDetalle} />);
    fireEvent.click(screen.getByText(/ver detalle/i));
    expect(mockVerDetalle).toHaveBeenCalledWith('PED-001');
  });

  it('muestra lista de productos al abrir el detalle del pedido', () => {
    const pedidoDetalle = {
      ID_Pedido: 'PED-001',
      Productos: [
        { Nombre_producto: 'Café Geisha', Cantidad: 2, Precio: 25000 },
        { Nombre_producto: 'Café Bourbon', Cantidad: 1, Precio: 30000 }
      ]
    };
    render(<HistorialPedidos pedidoSeleccionado={pedidoDetalle} mostrarDetalle={true} />);
    expect(screen.getByText('Café Geisha')).toBeInTheDocument();
    expect(screen.getByText('Café Bourbon')).toBeInTheDocument();
  });

  it('muestra el subtotal en el detalle del pedido', () => {
    const pedidoDetalle = {
      ID_Pedido: 'PED-001',
      Subtotal: 80000,
      Productos: []
    };
    render(<HistorialPedidos pedidoSeleccionado={pedidoDetalle} mostrarDetalle={true} />);
    expect(screen.getByText(/subtotal:/i)).toBeInTheDocument();
    expect(screen.getByText(/\$80\.000/i)).toBeInTheDocument();
  });

  it('muestra el costo de envío en el detalle del pedido', () => {
    const pedidoDetalle = {
      ID_Pedido: 'PED-001',
      Costo_Envio: 5000,
      Productos: []
    };
    render(<HistorialPedidos pedidoSeleccionado={pedidoDetalle} mostrarDetalle={true} />);
    expect(screen.getByText(/envío:/i)).toBeInTheDocument();
  });

  it('muestra el método de pago utilizado en el pedido', () => {
    const pedidoDetalle = {
      ID_Pedido: 'PED-001',
      Metodo_Pago: 'Efectivo contra entrega',
      Productos: []
    };
    render(<HistorialPedidos pedidoSeleccionado={pedidoDetalle} mostrarDetalle={true} />);
    expect(screen.getByText(/Efectivo contra entrega/i)).toBeInTheDocument();
  });

  it('muestra la fecha límite de pago cuando el método es por confirmar', () => {
    const pedidoDetalle = {
      ID_Pedido: 'PED-001',
      Metodo_Pago: 'Transferencia',
      Fecha_Limite_Pago: '2026-11-28',
      Productos: []
    };
    render(<HistorialPedidos pedidoSeleccionado={pedidoDetalle} mostrarDetalle={true} />);
    expect(screen.getByText(/fecha límite de pago/i)).toBeInTheDocument();
    expect(screen.getByText('2026-11-28')).toBeInTheDocument();
  });

  it('muestra botón "Volver al Historial" desde la vista de detalle', () => {
    render(<HistorialPedidos mostrarDetalle={true} onVolver={mockVolver} />);
    expect(screen.getByText(/volver al historial/i)).toBeInTheDocument();
  });

  it('al hacer clic en "Volver" regresa a la lista de pedidos', () => {
    render(<HistorialPedidos mostrarDetalle={true} onVolver={mockVolver} />);
    fireEvent.click(screen.getByText(/volver al historial/i));
    expect(mockVolver).toHaveBeenCalledTimes(1);
  });

  it('muestra botón "Descargar Recibo PDF" en pedidos finalizados', () => {
    const pedidoDetalle = {
      ID_Pedido: 'PED-001',
      Estado: 'Entregado',
      Productos: []
    };
    render(<HistorialPedidos pedidoSeleccionado={pedidoDetalle} mostrarDetalle={true} />);
    expect(screen.getByText(/descargar recibo/i)).toBeInTheDocument();
  });

  it('muestra línea de tiempo de estados del pedido: Procesando → Enviado → Entregado', () => {
    const pedidoDetalle = {
      ID_Pedido: 'PED-001',
      Estados: [
        { Nombre_Estado: 'Procesando', Fecha: '2026-11-20 10:00' },
        { Nombre_Estado: 'Enviado', Fecha: '2026-11-21 08:00' },
        { Nombre_Estado: 'Entregado', Fecha: '2026-11-22 15:00' }
      ]
    };
    render(<HistorialPedidos pedidoSeleccionado={pedidoDetalle} mostrarDetalle={true} />);
    expect(screen.getByText('Procesando')).toBeInTheDocument();
    expect(screen.getByText('Enviado')).toBeInTheDocument();
    expect(screen.getByText('Entregado')).toBeInTheDocument();
  });
});
