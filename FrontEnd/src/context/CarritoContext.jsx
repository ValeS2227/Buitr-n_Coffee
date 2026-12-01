import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../config.js';

const CarritoContext = createContext();
const carritoVacio = { items: [], total: 0 };
const obtenerToken = () => localStorage.getItem('token');

export const useCarrito = () => {
  const context = useContext(CarritoContext);
  if (!context) {
    throw new Error('useCarrito debe usarse dentro de CarritoProvider');
  }
  return context;
};

export const CarritoProvider = ({ children }) => {
  const [carrito, setCarrito] = useState(carritoVacio);
  const [cargando, setCargando] = useState(() => Boolean(obtenerToken()));

  const obtenerCarrito = useCallback(async () => {
    const token = obtenerToken();
    if (!token) {
      setCarrito(carritoVacio);
      setCargando(false);
      return;
    }

    setCargando(true);
    try {
      const res = await axios.get(`${API_URL}/api/carrito`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setCarrito(res.data);
    } catch (error) {
      console.error('Error al obtener carrito:', error);
      if (error.response?.status === 401) setCarrito(carritoVacio);
    } finally {
      setCargando(false);
    }
  }, []);

  const agregarAlCarrito = async (productoId, cantidad = 1) => {
    const token = obtenerToken();
    if (!token) {
      alert('Debes iniciar sesión para agregar productos al carrito');
      return false;
    }

    try {
      await axios.post(
        `${API_URL}/api/carrito/agregar`,
        { productoId, cantidad },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      await obtenerCarrito();
      alert('Producto agregado al carrito');
      return true;
    } catch (error) {
      console.error('Error al agregar producto al carrito:', error);
      alert(error.response?.data?.message || 'Error al agregar producto al carrito');
      return false;
    }
  };

  const actualizarCantidad = async (itemId, cantidad) => {
    const token = obtenerToken();
    if (!token) return;

    try {
      await axios.put(`${API_URL}/api/carrito/actualizar/${itemId}`, { cantidad }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      await obtenerCarrito();
    } catch (error) {
      console.error('Error al actualizar cantidad:', error);
    }
  };

  const eliminarDelCarrito = async (itemId) => {
    const token = obtenerToken();
    if (!token) return;

    try {
      await axios.delete(`${API_URL}/api/carrito/eliminar/${itemId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      await obtenerCarrito();
    } catch (error) {
      console.error('Error al eliminar del carrito:', error);
    }
  };

  const vaciarCarrito = async () => {
    const token = obtenerToken();
    if (!token) {
      setCarrito(carritoVacio);
      return;
    }

    try {
      await axios.delete(`${API_URL}/api/carrito/vaciar`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setCarrito(carritoVacio);
    } catch (error) {
      console.error('Error al vaciar carrito:', error);
    }
  };

  useEffect(() => {
    const sincronizarSesion = () => { void obtenerCarrito(); };
    sincronizarSesion();
    window.addEventListener('auth-change', sincronizarSesion);
    window.addEventListener('storage', sincronizarSesion);
    return () => {
      window.removeEventListener('auth-change', sincronizarSesion);
      window.removeEventListener('storage', sincronizarSesion);
    };
  }, [obtenerCarrito]);

  return (
    <CarritoContext.Provider value={{
      carrito,
      cargando,
      agregarAlCarrito,
      actualizarCantidad,
      eliminarDelCarrito,
      vaciarCarrito,
      obtenerCarrito,
    }}>
      {children}
    </CarritoContext.Provider>
  );
};

