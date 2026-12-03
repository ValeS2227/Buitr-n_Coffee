import { render, screen } from '@testing-library/react';
import HistorialPedidos from '../HistorialPedidos';

describe('Historial de Pedidos — Visualización', () => {

  it('debe mostrar el título "Historial de Pedidos"', () => {
    render(<HistorialPedidos />);
    expect(screen.getByRole('heading', { name: /historial de pedidos/i })).toBeInTheDocument();
  });

  it('debe mostrar mensaje cuando no hay pedidos realizados', () => {
    render(<HistorialPedidos pedidos={[]} />);
    expect(screen.getByText(/no has realizado pedidos aún/i)).toBeInTheDocument();
  });

  it('debe mostrar el número de pedido de cada orden', () => {
    const pedidos = [
      { ID_Pedido: 'PED-001', Fecha: '2026-11-20', Total: 75000, Estado: 'Entregado' }
    ];
    render(<HistorialPedidos pedidos={pedidos} />);
    expect(screen.getByText('PED-001')).toBeInTheDocument();
  });

  it('debe mostrar la fecha de cada pedido', () => {
    const pedidos = [
      { ID_Pedido: 'PED-001', Fecha: '2026-11-20', Total: 75000, Estado: 'Entregado' }
    ];
    render(<HistorialPedidos pedidos={pedidos} />);
    expect(screen.getByText('2026-11-20')).toBeInTheDocument();
  });

  it('debe mostrar el monto total del pedido formateado', () => {
    const pedidos = [
      { ID_Pedido: 'PED-001', Fecha: '2026-11-20', Total: 75000, Estado: 'Entregado' }
    ];
    render(<HistorialPedidos pedidos={pedidos} />);
    expect(screen.getByText(/\$75\.000/i)).toBeInTheDocument();
  });

  it('debe mostrar el estado del pedido con etiqueta visible', () => {
    const pedidos = [
      { ID_Pedido: 'PED-001', Fecha: '2026-11-20', Total: 75000, Estado: 'En proceso' }
    ];
    render(<HistorialPedidos pedidos={pedidos} />);
    expect(screen.getByText('En proceso')).toBeInTheDocument();
  });

  it('debe mostrar el botón "Ver Detalle" en cada pedido', () => {
    const pedidos = [
      { ID_Pedido: 'PED-001', Fecha: '2026-11-20', Total: 75000, Estado: 'Entregado' }
    ];
    render(<HistorialPedidos pedidos={pedidos} />);
    expect(screen.getByText(/ver detalle/i)).toBeInTheDocument();
  });

  it('debe mostrar la cantidad de productos del pedido', () => {
    const pedidos = [
      { ID_Pedido: 'PED-001', Cantidad_Productos: 3, Total: 75000 }
    ];
    render(<HistorialPedidos pedidos={pedidos} />);
    expect(screen.getByText(/3 productos/i)).toBeInTheDocument();
  });
});
