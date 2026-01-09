// 1. Inicializar el mapa
const map = L.map('map').setView([20.5183, -99.9074], 18);


// 🔹 Capas de terrenos para filtros
const capasTerrenos = [];

// 2. Capa base
L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
    maxZoom: 20,
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    attribution: '&copy; Google'
}).addTo(map);



// 3. Colores por estado
function getColor(status) {
    if (!status) return '#95a5a6';

    switch (status.toUpperCase()) {
        case 'DISPONIBLE': return '#2ecc71';
        case 'APARTADO': return '#f1c40f';
        case 'VENDIDO': return '#e74c3c';
        default: return '#95a5a6';
    }
}

// 4. Cargar terrenos
async function cargarTerrenos() {
    try {
        const response = await fetch('/api/terrenos');
        const terrenos = await response.json();

        terrenos.forEach(terreno => {
            if (!terreno.GeoJsonData) return;

            try {
                const geoData = JSON.parse(
                    terreno.GeoJsonData.replace(/[\n\t\r]/g, '').trim()
                );

                // 🟦 LOTE PADRE (visual + tooltip)
                if (terreno.Type === 'LOTE') {
                    L.geoJSON(geoData, {
                        style: {
                              color: '#0a3d62',        // Borde azul oscuro
                             weight: 4,               // Más grosor
                             fillColor: '#1e3799',    // Relleno azul profundo
                             fillOpacity: 0.25        // Se ve, pero no estorba
                                }

                    })
                    .bindTooltip(`
                        <strong>${terreno.Code}</strong><br>
                        Fraccionamiento: ${terreno.Fraccionamiento || 'Vista Azure'}
                    `, { sticky: true })
                    .addTo(map);

                    return;
                }

                // 🟩🟨🟥 TERRENOS
                const layerTerreno = L.geoJSON(geoData, {
                    style: {
                        color: 'white',
                        weight: 2,
                        fillColor: getColor(terreno.Status),
                        fillOpacity: 0.6
                    },
                    onEachFeature: function (feature, layer) {

                        const formattedPrice = terreno.Price.toLocaleString('es-MX', {
                            style: 'currency',
                            currency: 'MXN',
                            minimumFractionDigits: 2
                        });

                        layer.bindPopup(`
<div style="width:280px;font-family:Arial;">

<img id="img-${terreno.LandId}"
  src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=400&q=80"
  style="width:100%;height:180px;object-fit:cover;border-radius:8px;" />

<div style="display:flex;gap:6px;margin-top:6px;">
  <img onclick="cambiarImg(${terreno.LandId},1)" src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=200&q=80" style="width:85px;height:65px;border-radius:5px;cursor:pointer;" />
  <img onclick="cambiarImg(${terreno.LandId},2)" src="https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=200&q=80" style="width:85px;height:65px;border-radius:5px;cursor:pointer;" />
  <img onclick="cambiarImg(${terreno.LandId},3)" src="https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=200&q=80" style="width:85px;height:65px;border-radius:5px;cursor:pointer;" />
</div>

<h4>Terreno ${terreno.Code}</h4>
<p><strong>Fraccionamiento:</strong> ${terreno.Fraccionamiento || 'N/D'}</p>
<p><strong>Manzana:</strong> ${terreno.Manzana || 'N/D'}</p>
<p><strong>Calle:</strong> ${terreno.Calle || 'N/D'}</p>
<p><strong>Estado:</strong> ${terreno.Status}</p>
<p><strong>Precio:</strong> ${formattedPrice}</p>
<p><strong>Superficie:</strong> ${terreno.Size} m²</p>

<div style="text-align:center;margin-top:8px;">
${terreno.Status === 'Disponible'
  ? `
    <button 
      onclick="window.location.href='/formulario_apartado.html?landId=${terreno.LandId}&code=${terreno.Code}'"
      style="background:#007bff;color:white;border:none;padding:6px 12px;border-radius:5px;cursor:pointer; margin-bottom:6px;">
      🛒 Apartar terreno
    </button>

    <br>

    <button 
      onclick="window.location.href='/formulario_venta.html?landId=${terreno.LandId}&code=${terreno.Code}&price=${terreno.Price}&size=${terreno.Size}'"
      style="background:#28a745;color:white;border:none;padding:6px 12px;border-radius:5px;cursor:pointer;">
      💳 Comprar
    </button>
  `
  : `
    <button disabled
      style="background:#999;color:white;border:none;padding:6px 12px;border-radius:5px;">
      🔒 No disponible
    </button>
  `
}

</div>
</div>
                        `);

                        layer.on('mouseover', () => layer.setStyle({ fillOpacity: 0.9 }));
                        layer.on('mouseout', () => layer.setStyle({ fillOpacity: 0.6 }));
                    }
                }).addTo(map);

                // 🔹 Guardar capa para filtros
                capasTerrenos.push({
                    layer: layerTerreno,
                    lote: terreno.ParentLotId,
                    manzana: terreno.Manzana
                });

            } catch (e) {
                console.error(`Error GeoJSON ${terreno.Code}:`, e.message);
            }
        });

        poblarFiltros();

    } catch (error) {
        console.error('Error cargando mapa:', error);
    }
}

// 5. Poblar filtros
function poblarFiltros() {
    const filtroLote = document.getElementById('filtroLote');
    const filtroManzana = document.getElementById('filtroManzana');

    const lotes = [...new Set(capasTerrenos.map(t => t.lote))];
    const manzanas = [...new Set(capasTerrenos.map(t => t.manzana))];

    lotes.forEach(l => {
        const opt = document.createElement('option');
        opt.value = l;
        opt.textContent = `Lote ${l}`;
        filtroLote.appendChild(opt);
    });

    manzanas.forEach(m => {
        if (!m) return;
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        filtroManzana.appendChild(opt);
    });
}

// 6. Aplicar filtros
function aplicarFiltros() {
    const lote = document.getElementById('filtroLote').value;
    const manzana = document.getElementById('filtroManzana').value;

    capasTerrenos.forEach(t => {
        const visible =
            (!lote || t.lote == lote) &&
            (!manzana || t.manzana == manzana);

        visible ? map.addLayer(t.layer) : map.removeLayer(t.layer);
    });
}

document.getElementById('filtroLote').addEventListener('change', aplicarFiltros);
document.getElementById('filtroManzana').addEventListener('change', aplicarFiltros);

// 7. Cargar mapa
cargarTerrenos();

// 8. Cambiar imágenes
function cambiarImg(landId, num) {
    const img = document.getElementById(`img-${landId}`);
    const imgs = {
        1: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=400&q=80',
        2: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=400&q=80',
        3: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=400&q=80'
    };
    img.src = imgs[num];
}
