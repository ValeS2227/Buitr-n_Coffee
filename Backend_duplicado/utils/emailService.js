const nodemailer = require("nodemailer");

// Usa una "contraseña de aplicación" de Gmail, NO tu contraseña normal.
// Genera una en: https://myaccount.google.com/apppasswords
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER?.trim(),
    pass: process.env.EMAIL_PASS?.replace(/\s+/g, ""),
  },
});

function describirErrorCorreo(error) {
  if (error?.code === "EAUTH" || Number(error?.responseCode) === 535) {
    return "Gmail rechazó las credenciales del servidor. Actualiza EMAIL_USER y EMAIL_PASS con una contraseña de aplicación válida en el .env del backend.";
  }
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET"].includes(error?.code)) {
    return "No fue posible conectar con Gmail. Revisa la conexión del servidor e inténtalo de nuevo.";
  }
  return "No se pudo enviar el correo. Revisa la configuración de correo del backend.";
}

/**
 * Envía un correo con el código de verificación (usado tanto para
 * verificar el email al registrarse como para recuperar contraseña).
 */
async function enviarCodigoVerificacion(destinatario, codigo) {
  const mailOptions = {
    from: `"Buitrón Coffee" <${process.env.EMAIL_USER}>`,
    to: destinatario,
    subject: "Tu código de verificación - Buitrón Coffee",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
        <div style="background: #7a3b1e; padding: 20px; text-align: center;">
          <h1 style="color: white; margin: 0;">☕ Buitrón Coffee</h1>
        </div>
        <div style="padding: 24px; border: 1px solid #eee; border-top: none;">
          <p>Tu código de verificación es:</p>
          <div style="font-size: 32px; font-weight: bold; letter-spacing: 8px; text-align: center; margin: 20px 0; color: #7a3b1e;">
            ${codigo}
          </div>
          <p>Este código expira en 10 minutos. Si no solicitaste este código, puedes ignorar este correo.</p>
        </div>
      </div>
    `,
  };

  return transporter.sendMail(mailOptions);
}

/**
 * Envía una alerta de stock bajo al administrador (usada por estadisticas.routes.js).
 */
async function enviarCorreoAlertaStock(destinatario, nombreAdmin, productosStockBajo, htmlPersonalizado) {
  const mailOptions = {
    from: `"Buitrón Coffee" <${process.env.EMAIL_USER}>`,
    to: destinatario,
    subject: "⚠️ Alerta de stock bajo - Buitrón Coffee",
    html:
      htmlPersonalizado ||
      `<p>Hola ${nombreAdmin}, hay ${productosStockBajo.length} producto(s) con stock bajo.</p>`,
  };

  return transporter.sendMail(mailOptions);
}

module.exports = {
  enviarCodigoVerificacion,
  enviarCorreoAlertaStock,
  describirErrorCorreo,
};
