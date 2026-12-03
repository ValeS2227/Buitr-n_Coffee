import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import Carrito from '../Carrito';
import { useCarrito } from '../context/CarritoContext';

jest.mock('../context/CarritoContext');
const mockCargarCarrito = {
  carrito: { items: [], total: 0 },
  actualizarCantidad: jest.fn(),
  eliminarDelCarrito: jest.fn(),
  vaciarCarrito: jest.fn(),
  cargando: false,
};

describe('Carrito — Visualización', () => {

  it('debe mostrar mensaje "Tu carrito está vacío" cuando no hay productos', () => {
    useCarrito.mockReturnValue({ ...mockCargarCarrito, carrito: { items: [], total: 0 } });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    expect(screen.getByText(/tu carrito está vacío/i)).toBeInTheDocument();
  });

  it('debe mostrar el botón "Ver productos" cuando está vacío', () => {
    useCarrito.mockReturnValue({ ...mockCargarCarrito, carrito: { items: [], total: 0 } });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    expect(screen.getByText(/ver productos/i)).toBeInTheDocument();
  });

  it('debe mostrar el título "Mi Carrito" con productos cargados', () => {
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [
          { ID_Carrito: 1, Nombre_producto: 'Café Geisha', Precio: 25000, Cantidad: 1, imagen: 'prueba.jpg' }
        ],
        total: 25000
      }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    expect(screen.getByRole('heading', { name: /mi carrito/i })).toBeInTheDocument();
  });

  it('debe mostrar los encabezados de la tabla: Producto, Precio, Cantidad, Subtotal', () => {
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [
          { ID_Carrito: 1, Nombre_producto: 'Café Geisha', Precio: 25000, Cantidad: 1, imagen: 'prueba.jpg' }
        ],
        total: 25000
      }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    expect(screen.getByText('Producto')).toBeInTheDocument();
    expect(screen.getByText('Precio')).toBeInTheDocument();
    expect(screen.getByText('Cantidad')).toBeInTheDocument();
    expect(screen.getByText('Subtotal')).toBeInTheDocument();
  });

  it('debe mostrar la sección "Resumen del pedido"', () => {
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [
          { ID_Carrito: 1, Nombre_producto: 'Café Geisha', Precio: 25000, Cantidad: 1, imagen: 'prueba.jpg' }
        ],
        total: 25000
      }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    expect(screen.getByText(/resumen del pedido/i)).toBeInTheDocument();
  });

  it('debe mostrar los botones: Continuar con el Pedido, Vaciar carrito, Seguir comprando', () => {
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [
          { ID_Carrito: 1, Nombre_producto: 'Café Geisha', Precio: 25000, Cantidad: 1, imagen: 'prueba.jpg' }
        ],
        total: 25000
      }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    expect(screen.getByText(/continuar con el pedido/i)).toBeInTheDocument();
    expect(screen.getByText(/vaciar carrito/i)).toBeInTheDocument();
    expect(screen.getByText(/seguir comprando/i)).toBeInTheDocument();
  });

  it('debe mostrar "Gratis" en el envío cuando el subtotal es mayor o igual a 50.000', () => {
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: { items: [{ ID_Carrito: 1 }], total: 50000 }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    expect(screen.getByText(/Gratis/i)).toBeInTheDocument();
  });
});
