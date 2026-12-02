import { render, screen, fireEvent } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import Carrito from '../Carrito';
import { useCarrito } from '../context/CarritoContext';
import axios from 'axios';

jest.mock('../context/CarritoContext');
jest.mock('axios');

const mockCargarCarrito = {
  carrito: { items: [], total: 0 },
  actualizarCantidad: jest.fn(),
  eliminarDelCarrito: jest.fn(),
  vaciarCarrito: jest.fn(),
  cargando: false,
};

describe('Carrito — Operaciones', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
  });

  it('llama a eliminarDelCarrito al hacer clic en el botón eliminar', () => {
    const mockEliminar = jest.fn();
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [
          { ID_Carrito: 1, Nombre_producto: 'Café Geisha', Precio: 25000, Cantidad: 1, imagen: 'prueba.jpg' }
        ],
        total: 25000
      },
      eliminarDelCarrito: mockEliminar
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    const botonEliminar = screen.getByRole('button', { name: /🗑️/i });
    fireEvent.click(botonEliminar);
    expect(mockEliminar).toHaveBeenCalledWith(1);
  });

  it('actualiza la cantidad del producto al cambiar el valor del input', () => {
    const mockActualizar = jest.fn();
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [
          { ID_Carrito: 1, Nombre_producto: 'Café Geisha', Precio: 25000, Cantidad: 1, imagen: 'prueba.jpg' }
        ],
        total: 25000
      },
      actualizarCantidad: mockActualizar
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    const inputCantidad = screen.getByRole('spinbutton');
    fireEvent.change(inputCantidad, { target: { value: '3' } });
    expect(mockActualizar).toHaveBeenCalledWith(1, 3);
  });

  it('ejecuta vaciarCarrito al hacer clic en el botón correspondiente', () => {
    const mockVaciar = jest.fn();
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [
          { ID_Carrito: 1, Nombre_producto: 'Café Geisha', Precio: 25000, Cantidad: 1, imagen: 'prueba.jpg' }
        ],
        total: 25000
      },
      vaciarCarrito: mockVaciar
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/vaciar carrito/i));
    expect(mockVaciar).toHaveBeenCalledTimes(1);
  });

  it('muestra alerta de inicio de sesión al continuar sin token', () => {
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: { items: [{ ID_Carrito: 1 }], total: 25000 }
    });
    window.alert = jest.fn();
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    expect(window.alert).toHaveBeenCalledWith("Debes iniciar sesión para continuar");
  });

  it('muestra formulario de métodos de pago cuando hay sesión activa', async () => {
    localStorage.setItem('token', 'token-falso');
    axios.get.mockResolvedValue({ data: { ID_Usuario: 1, Nombre: 'Usuario Prueba' } });
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: { items: [{ ID_Carrito: 1 }], total: 25000 }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    expect(await screen.findByText(/método de pago/i)).toBeInTheDocument();
  });

  it('muestra las tres opciones de método de pago disponibles', async () => {
    localStorage.setItem('token', 'token-falso');
    axios.get.mockResolvedValue({ data: { ID_Usuario: 1 } });
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: { items: [{ ID_Carrito: 1 }], total: 25000 }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    expect(await screen.findByText(/Efectivo contra entrega/i)).toBeInTheDocument();
    expect(screen.getByText(/Transferencia bancaria/i)).toBeInTheDocument();
    expect(screen.getByText(/Tarjeta débito\/crédito/i)).toBeInTheDocument();
  });

  it('muestra botones Confirmar Pedido y Cancelar en el formulario de pago', async () => {
    localStorage.setItem('token', 'token-falso');
    axios.get.mockResolvedValue({ data: { ID_Usuario: 1 } });
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: { items: [{ ID_Carrito: 1 }], total: 25000 }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    expect(await screen.findByText(/Confirmar Pedido/i)).toBeInTheDocument();
    expect(screen.getByText(/Cancelar/i)).toBeInTheDocument();
  });

  it('muestra mensaje de carrito vacío al intentar confirmar sin productos', async () => {
    localStorage.setItem('token', 'token-falso');
    axios.get.mockResolvedValue({ data: { ID_Usuario: 1 } });
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: { items: [], total: 0 }
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    expect(await screen.findByText(/tu carrito está vacío/i)).toBeInTheDocument();
  });

  it('muestra mensaje de éxito y número de pedido tras confirmar compra exitosa', async () => {
    const mockVaciar = jest.fn();
    localStorage.setItem('token', 'token-falso');
    axios.get.mockResolvedValue({ data: { ID_Usuario: 1 } });
    axios.post.mockResolvedValue({
      data: { ID_Pedido: 101, fecha_limite: '2026-12-01' }
    });
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [{ ID_Carrito: 1, Nombre_producto: 'Café', Precio: 25000, Cantidad: 1 }],
        total: 25000
      },
      vaciarCarrito: mockVaciar
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    expect(await screen.findByText(/método de pago/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/confirmar pedido/i));
    expect(await screen.findByText(/¡Pedido realizado con éxito!/i)).toBeInTheDocument();
    expect(screen.getByText(/Número de pedido:/i)).toBeInTheDocument();
  });

  it('muestra botón "Descargar Recibo" después de confirmar compra', async () => {
    const mockVaciar = jest.fn();
    localStorage.setItem('token', 'token-falso');
    axios.get.mockResolvedValue({ data: { ID_Usuario: 1 } });
    axios.post.mockResolvedValue({
      data: { ID_Pedido: 102, fecha_limite: '2026-12-01' }
    });
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [{ ID_Carrito: 1, Nombre_producto: 'Café', Precio: 25000, Cantidad: 1 }],
        total: 25000
      },
      vaciarCarrito: mockVaciar
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    fireEvent.click(await screen.findByText(/confirmar pedido/i));
    expect(await screen.findByText(/descargar recibo/i)).toBeInTheDocument();
  });

  it('muestra botón "Seguir comprando" que aparece tras compra exitosa', async () => {
    const mockVaciar = jest.fn();
    localStorage.setItem('token', 'token-falso');
    axios.get.mockResolvedValue({ data: { ID_Usuario: 1 } });
    axios.post.mockResolvedValue({
      data: { ID_Pedido: 103, fecha_limite: '2026-12-01' }
    });
    useCarrito.mockReturnValue({
      ...mockCargarCarrito,
      carrito: {
        items: [{ ID_Carrito: 1, Nombre_producto: 'Café', Precio: 25000, Cantidad: 1 }],
        total: 25000
      },
      vaciarCarrito: mockVaciar
    });
    render(
      <BrowserRouter>
        <Carrito />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByText(/continuar con el pedido/i));
    fireEvent.click(await screen.findByText(/confirmar pedido/i));
    expect(await screen.findByText(/seguir comprando/i)).toBeInTheDocument();
  });
});
