import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API_URL } from "../config.js";
import "../estilos/olvido.css";

function OlvidoContrasena() {
  const navigate = useNavigate();
  const [paso, setPaso] = useState(1);
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [nuevaClave, setNuevaClave] = useState("");
  const [confirmarClave, setConfirmarClave] = useState("");
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState({ texto: "", tipo: "" });

  const solicitarCodigo = async (e) => {
    e.preventDefault();
    setCargando(true);
    try {
      const correo = email.trim().toLowerCase();
      await axios.post(`${API_URL}/api/auth/olvido-contrasena`, { Correo: correo });
      setEmail(correo);
      setMensaje({ texto: "Código enviado a tu correo", tipo: "exito" });
      setPaso(2);
    } catch (error) {
      setMensaje({ texto: error.response?.data?.message || error.message || "No se pudo enviar el código", tipo: "error" });
    } finally {
      setCargando(false);
    }
  };

  const verificarCodigo = async (e) => {
    e.preventDefault();
    setCargando(true);
    try {
      await axios.post(`${API_URL}/api/auth/verificar-codigo`, { Correo: email.trim().toLowerCase(), codigo });
      setMensaje({ texto: "Código verificado", tipo: "exito" });
      setPaso(3);
    } catch (error) {
      setMensaje({ texto: error.response?.data?.message || error.message || "No se pudo verificar el código", tipo: "error" });
    } finally {
      setCargando(false);
    }
  };

  const restablecer = async (e) => {
    e.preventDefault();
    if (nuevaClave !== confirmarClave) {
      setMensaje({ texto: "Las contraseñas no coinciden", tipo: "error" });
      return;
    }
    if (nuevaClave.length < 8) {
      setMensaje({ texto: "La contraseña debe tener al menos 8 caracteres", tipo: "error" });
      return;
    }

    setCargando(true);
    try {
      await axios.post(`${API_URL}/api/auth/restablecer-contrasena`, {
        Correo: email.trim().toLowerCase(),
        codigo,
        nuevaClave
      });
      setMensaje({ texto: "Contraseña actualizada. Redirigiendo...", tipo: "exito" });
      setTimeout(() => navigate("/login"), 2000);
    } catch (error) {
      setMensaje({ texto: error.response?.data?.message || error.message || "No se pudo actualizar la contraseña", tipo: "error" });
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="olvido-page">
      <div className="olvido-container">
        <div className="olvido-card">
          <h1>¿Olvidaste tu contraseña?</h1>
          
          {mensaje.texto && <div className={`mensaje ${mensaje.tipo}`}>{mensaje.texto}</div>}
          
          {paso === 1 && (
            <form onSubmit={solicitarCodigo}>
              <p>Ingresa tu correo electrónico</p>
              <input type="email" placeholder="tu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              <button type="submit" disabled={cargando}>{cargando ? "Enviando..." : "Enviar código"}</button>
            </form>
          )}
          
          {paso === 2 && (
            <form onSubmit={verificarCodigo}>
              <p>Ingresa el código de 6 dígitos</p>
              <input type="text" placeholder="Código" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
              <button type="submit" disabled={cargando}>{cargando ? "Verificando..." : "Verificar código"}</button>
              <button type="button" disabled={cargando} onClick={solicitarCodigo}>Reenviar código</button>
            </form>
          )}
          
          {paso === 3 && (
            <form onSubmit={restablecer}>
              <p>Ingresa tu nueva contraseña</p>
              <input type="password" placeholder="Nueva contraseña (mínimo 8 caracteres)" value={nuevaClave} onChange={(e) => setNuevaClave(e.target.value)} minLength={8} autoComplete="new-password" required />
              <input type="password" placeholder="Confirmar contraseña" value={confirmarClave} onChange={(e) => setConfirmarClave(e.target.value)} minLength={8} autoComplete="new-password" required />
              <button type="submit" disabled={cargando}>{cargando ? "Guardando..." : "Restablecer"}</button>
            </form>
          )}
          
          <div className="olvido-links">
            <button onClick={() => navigate("/login")}>← Volver al inicio</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default OlvidoContrasena;
