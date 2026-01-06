const QRCode = require('qrcode');

async function generarQR(texto) {
  try {
    return await QRCode.toDataURL(texto);
  } catch (error) {
    console.error('❌ Error generando QR:', error);
    return null;
  }
}

module.exports = generarQR;
