// 1. Inicializar el mapa (Centrado en tus terrenos de Hidalgo)
const map = L.map('map').setView([20.5183, -99.9074], 18); 

// 2. Agregar la capa de calles (OpenStreetMap)
L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
    maxZoom: 20,
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    attribution: '&copy; Google'
}).addTo(map);


// 3. Función para definir los colores según el estado
function getColor(status) {
    if (!status) return '#95a5a6';

    switch (status.toUpperCase()) {
        case 'DISPONIBLE':
            return '#2ecc71'; // Verde
        case 'APARTADO':
            return '#f1c40f'; // Amarillo
        case 'VENDIDO':
            return '#e74c3c'; // Rojo
        default:
            return '#95a5a6'; // Gris
    }
}


// 4. Función Principal: Cargar terrenos desde tu API (Backend)
async function cargarTerrenos() {
    try {
        const response = await fetch('/api/terrenos');
        const terrenos = await response.json();

        // Recorre cada terreno recibido
        terrenos.forEach(terreno => {
            if (!terreno.GeoJsonData) return; // Saltar si no hay datos

            try {
                // *** 1. LIMPIEZA DE CADENA ***
                let cleanGeoData = terreno.GeoJsonData.replace(/[\n\t\r]/g, '').trim(); 
                
                // *** 2. PARSEO CRÍTICO ***
                const geoData = JSON.parse(cleanGeoData);

                // Dibuja el polígono en el mapa
                L.geoJSON(geoData, {
                    style: {
                        color: 'white', 
                        weight: 2,
                        fillColor: getColor(terreno.Status), 
                        fillOpacity: 0.6
                    },
                    // CONFIGURACIÓN DEL POPUP CORREGIDA
                    onEachFeature: function (feature, layer) {
                        // Formateo seguro del precio (MXN)
                        const formattedPrice = terreno.Price.toLocaleString('es-MX', {
                            style: 'currency',
                            currency: 'MXN',
                            minimumFractionDigits: 2
                        });
                        

                        //MEJORANDO EL POPUP
   layer.bindPopup(`
  <div style="width:280px; font-family: Arial, sans-serif;">
    
    <!-- Imagen principal -->
    <img 
      id="img-${terreno.LandId}"
      src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=400&q=80"
      style="width:100%; height:180px; object-fit:cover; border-radius:8px;"
    />

    <!-- Mini galería -->
    <div style="display:flex; gap:6px; margin-top:6px;">
      <img onclick="cambiarImg(${terreno.LandId}, 1)" 
        src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=200&q=80"
        style="width:85px; height:65px; object-fit:cover; cursor:pointer; border-radius:5px;border:2px solid #ddd;"
      />
      <img onclick="cambiarImg(${terreno.LandId}, 2)" 
        src="https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=200&q=80"
        style="width:85px; height:65px; object-fit:cover; cursor:pointer; border-radius:5px;border:2px solid #ddd;"
      />
      <img onclick="cambiarImg(${terreno.LandId}, 3)" 
        src="https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=200&q=80"
        style="width:85px; height:65px; object-fit:cover; cursor:pointer; border-radius:5px;border:2px solid #ddd;"
      />
    </div>

    <h4 style="margin:8px 0;">Lote ${terreno.Code}</h4>
    <p style="margin:2px 0;"><strong>Estado:</strong> ${terreno.Status}</p>
    <p style="margin:2px 0;"><strong>Precio:</strong> ${formattedPrice}</p>
    <p style="margin:2px 0;"><strong>Superficie:</strong> ${terreno.Size} m²</p>

    <p style="font-size:13px; color:#555;">
      Terreno campestre dentro del fraccionamiento Vista Azure.
    </p>

    <ul style="font-size:13px; padding-left:16px; margin:6px 0;">
  <li>✔ Acceso pavimentado</li>
  <li>✔ Servicios disponibles</li>
  <li>✔ Uso de suelo habitacional</li>
  <li>✔ Zona de alta plusvalía</li>
</ul>


    <div style="text-align:center; margin-top:8px;">
      <button 
        onclick="seleccionarTerreno(${terreno.LandId}, '${terreno.Status}', ${terreno.Price}, '${terreno.Code}', ${terreno.Size})"
        style="background:#007bff;color:white;border:none;padding:6px 12px;border-radius:5px;cursor:pointer;">
        ${terreno.Status === 'Disponible' ? '🛒 Apartar terreno' : '🔒 Ver detalles'}
      </button>

    </div>

  </div>
`);


                        



                        // Efecto visual al pasar el mouse
                        layer.on('mouseover', function () { this.setStyle({ fillOpacity: 0.9 }); });
                        layer.on('mouseout', function () { this.setStyle({ fillOpacity: 0.6 }); });
                    }
                }).addTo(map);

            } catch (e) {
                // Si el error ocurre, lo reportamos, pero el programa continúa
                console.error(`Error al parsear GeoJSON para ${terreno.Code} (LandId: ${terreno.LandId}):`, e.message);
                console.error("GeoJSON defectuoso:", terreno.GeoJsonData);
            }
        });

    } catch (error) {
        console.error("Error cargando el mapa:", error);
    }
}

// 5. Función que se ejecuta al dar clic en el botón del Popup
// Ahora acepta LandId, Status, Price, Code y Size.
async function seleccionarTerreno(landId, status) {

    if (!status || status.toUpperCase() !== 'DISPONIBLE') {
        alert('Este terreno no está disponible');
        return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
        alert('Debes iniciar sesión para apartar un terreno');
        window.location.href = '/login.html';
        return;
    }

    if (!confirm('¿Deseas apartar este terreno?')) return;

    try {
        const response = await fetch('/api/reservas/apartar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: 'Bearer ' + token
            },
            body: JSON.stringify({ landId })
        });

        const data = await response.json();

        if (!response.ok) {
            alert(data.msg || 'Error al apartar');
            return;
        }

        alert('Terreno apartado correctamente');
        location.reload();

    } catch (error) {
        console.error(error);
        alert('Error de conexión con el servidor');
    }
}






// *** CORRECCIÓN DEL ERROR DE SINTAXIS (Ln 114) ***
// Aseguramos que la función seleccionarTerreno esté correctamente cerrada antes de la asignación.

window.seleccionarTerreno = seleccionarTerreno;

// 6. Ejecutar la carga al iniciar
cargarTerrenos();


//CARGAR IMAGENES
function cambiarImg(landId, num) {
  const img = document.getElementById(`img-${landId}`);

  const imgs = {
    1: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=400&q=80',
    2: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=400&q=80',
    3: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=400&q=80'
  };

  img.src = imgs[num];
}
