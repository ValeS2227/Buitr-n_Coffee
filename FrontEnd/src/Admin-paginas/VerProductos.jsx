import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API_URL, getImagen } from "../config.js";
import "./estilos-admin/VerProductos.css";

const VerProductos = () => {
  const navigate = useNavigate();
  const [productos, setProductos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    obtenerProductos();
  }, []);

  const obtenerProductos = async () => {
    try {
      setCargando(true);
      const token = localStorage.getItem("token");

      const response = await axios.get(`${API_URL}/api/productos`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setProductos(response.data);
      setCargando(false);
    } catch (err) {
      console.error("Error al obtener productos:", err);
      setError("Error al cargar los productos");
      setCargando(false);
    }
  };

  const volver = () => {
    navigate("/admin");
  };

  if (cargando) {
    return (
      <div className="ver-productos-container">
        <div className="loading">Cargando productos...</div>
      </div>
    );
  }

  return (
    <div className="ver-productos-container">
      <div className="ver-productos-header">
        <button className="btn-volver" onClick={volver}>
          ← Volver al Panel
        </button>
        <h1>LISTA DE PRODUCTOS</h1>
        <button className="btn-actualizar-stock" onClick={obtenerProductos} type="button" disabled={cargando}>
          {cargando ? "Actualizando…" : "↻ Actualizar inventario"}
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="tabla-container">
        <table className="tabla-productos">
          <thead>
            <tr>
              <th>ID</th>
              <th>Imagen</th>
              <th>Nombre</th>
              <th>Descripción</th>
              <th>Categoría</th>
              <th>Precio</th>
              <th>Stock disponible</th>
            </tr>
          </thead>
          <tbody>
            {productos.length === 0 ? (
              <tr>
                <td colSpan="7" className="sin-datos">
                  No hay productos registrados
                </td>
              </tr>
            ) : (
              productos.map((producto) => (
                <tr key={producto.ID_Producto}>
                  <td>{producto.ID_Producto}</td>
                  <td>
                    <img
                      src={getImagen(producto.imagen || producto.Imagen || producto.imagen_url || producto.url_imagen)}
                      alt={producto.Nombre_producto || "Imagen del producto"}
                      className="producto-imagen"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = "/sin-imagen.svg";
                      }}
                    />
                  </td>
                  <td>{producto.Nombre_producto}</td>
                  <td>{producto.Descripcion || "-"}</td>
                  <td>{producto.Categoria}</td>
                  <td>${Number(producto.Precio).toLocaleString()}</td>
                  <td className={producto.Stock < 10 ? "stock-bajo" : ""}>
                    {producto.Stock}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default VerProductos;
