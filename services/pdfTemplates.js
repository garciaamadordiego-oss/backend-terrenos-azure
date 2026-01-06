exports.plantillaVentaPDF = (data) => `
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<style>
body { font-family: Arial; padding: 30px; }
h1 { color: #2c3e50; }
.section { margin-bottom: 15px; }
.label { font-weight: bold; }
</style>
</head>
<body>

<h1>Comprobante de Venta de Terreno</h1>

<div class="section">
  <span class="label">Cliente:</span> ${data.cliente}
</div>

<div class="section">
  <span class="label">Correo:</span> ${data.email}
</div>

<div class="section">
  <span class="label">Terreno:</span> ${data.terreno}
</div>

<div class="section">
  <span class="label">Precio Final:</span> $${Number(data.precio).toLocaleString('es-MX')}
</div>

<div class="section">
  <span class="label">Fecha de Venta:</span> ${data.fecha}
</div>

<div class="section">
  <span class="label">Código QR:</span><br><br>
  <img src="${data.qr}" width="200"/>
</div>

<p style="margin-top:30px;">
Este documento es un comprobante oficial de la venta.
</p>

</body>
</html>
`;
