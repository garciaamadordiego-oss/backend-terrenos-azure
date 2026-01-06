const { sql, connectDB } = require('../config/db');
const sendEmail = require('../services/emailService');


// ❌ PDF DESACTIVADO TEMPORALMENTE
// const pdf = require('html-pdf');
// const util = require('util');
// const pdfCreatePromise = util.promisify(pdf.create);
// Nota: La configuración de la BD (dbConfig) DEBE ser accesible aquí, si 'sql.connect(dbConfig)' falla.
// Si usas connectDB(), asegúrate de que sql.connect(dbConfig) sea reemplazado por await connectDB();


// 1. FUNCIÓN CREAR APARTADO


exports.crearApartado = async (req, res) => {
    const { landId } = req.body;
    const userId = req.user.id;

    if (!landId) {
        return res.status(400).json({ msg: 'Falta el ID del terreno' });
    }

    try {
        const pool = await connectDB();

        // 1️⃣ Ejecutar Stored Procedure (lógica principal)
        await pool.request()
            .input('UserId', sql.Int, userId)
            .input('LandId', sql.Int, landId)
            .execute('sp_ApartarTerreno');

        // ─────────────────────────────
        // 📧 CORREO DE CITA POR APARTADO
        // ─────────────────────────────

        // 📅 Calcular cita automática (2 días después a las 12:00 PM)
        const fechaCita = new Date();
        fechaCita.setDate(fechaCita.getDate() + 2);
        fechaCita.setHours(12, 0, 0, 0);

        const fechaCitaFormateada = fechaCita.toLocaleString('es-MX', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        // 🔎 Obtener datos para el correo
        const infoCorreo = await pool.request()
            .input('UserId', sql.Int, userId)
            .input('LandId', sql.Int, landId)
            .query(`
                SELECT TOP 1
                    u.Email,
                    u.FullName,
                    l.Code,
                    l.Size,
                    l.Price
                FROM Reservations r
                JOIN Users u ON r.UserId = u.UserId
                JOIN Lands l ON r.LandId = l.LandId
                WHERE r.UserId = @UserId AND r.LandId = @LandId
                ORDER BY r.CreatedAt DESC
            `);

        const info = infoCorreo.recordset[0];

        // 📧 Enviar correo (si falla, NO rompe el apartado)
        if (info?.Email) {
            try {
                await sendEmail({
                    to: info.Email,
                    subject: `📍 Cita para visitar terreno ${info.Code}`,
                    html: `
                        <h2>Apartado confirmado</h2>

                        <p>Hola <strong>${info.FullName}</strong>,</p>

                        <p>
                            Tu apartado para el terreno <strong>${info.Code}</strong>
                            ha sido registrado correctamente.
                        </p>

                        <p><strong>📅 Fecha de la cita:</strong><br>
                        ${fechaCitaFormateada}</p>

                        <p><strong>📍 Ubicación:</strong><br>
                        Desarrollo Vista Azure<br>
                        Hidalgo, México</p>

                        <p>
                            Por favor presenta este correo el día de tu visita.
                        </p>

                        <p style="margin-top:20px;">
                            Atentamente,<br>
                            <strong>Vista Azure Inmobiliaria</strong>
                        </p>
                    `
                });
            } catch (emailError) {
                console.error('❌ Error enviando correo de cita:', emailError.message);
            }
        }

        // ✅ Respuesta final
        return res.status(200).json({
            success: true,
            msg: 'Terreno apartado correctamente. Se envió correo con la cita.'
        });

    } catch (error) {
        console.error('❌ Error en Apartado:', error);

        if (
            error.originalError &&
            error.originalError.info &&
            error.originalError.info.message.includes('no está disponible')
        ) {
            return res.status(409).json({
                success: false,
                msg: 'Este terreno ya no está disponible'
            });
        }

        return res.status(500).json({
            success: false,
            msg: 'Error interno al procesar el apartado'
        });
    }
};



// ... (El resto del código de getMisApartados y confirmarVenta es correcto)

// 2. FUNCIÓN OBTENER HISTORIAL (getMisApartados)
exports.getMisApartados = async (req, res) => {
    const userId = req.user.id;

    try {
        const pool = await connectDB();

        const result = await pool.request()
            .input('UserId', sql.Int, userId)
            .query(`
                SELECT
                    r.ReservationId,
                    r.Status AS ReservationStatus,
                    r.CreatedAt,
                    r.ExpiresAt,
                    l.Code,
                    l.Size,
                    l.Price,
                    l.Status AS LandStatus
                FROM Reservations r
                INNER JOIN Lands l ON r.LandId = l.LandId
                WHERE r.UserId = @UserId
                ORDER BY r.CreatedAt DESC
            `);

        res.json(result.recordset);

    } catch (error) {
        console.error('Error obteniendo mis apartados:', error);
        res.status(500).json({ msg: 'Error al obtener mis apartados' });
    }
};



// 3. FUNCIÓN CONFIRMAR VENTA (Ajustamos solo el punto C3)
const confirmarVenta = async (req, res) => {
    // Desestructuramos el landId como 'landIdString' para evitar colisión con la variable parseada
    const { landId: landIdString, buyerEmail, buyerFullName, finalPrice, dateSold, notes } = req.body;
    const userId = req.userId; 

    // CORRECCIÓN CRÍTICA: Convertir landId a entero
    const landId = parseInt(landIdString);

    if (isNaN(landId) || !landId || !buyerEmail || !buyerFullName || !finalPrice) {
        return res.status(400).json({ msg: 'ID de terreno inválido o faltan datos obligatorios para confirmar la venta.' });
    }

    try {
        // Asumiendo que connectDB es la función correcta para la conexión, lo reemplazamos
        const pool = await connectDB(); 

        // 1. Actualizar el estado del terreno a 'Vendido'
        const updateResult = await pool.request()
            .input('landId', sql.Int, landId) // Usamos landId (entero)
            .input('status', sql.NVarChar, 'Vendido')
            .query('UPDATE Lands SET Status = @status WHERE LandId = @landId'); // Corregir a 'Lands' si 'Terrenos' no es el nombre correcto de la tabla

        if (updateResult.rowsAffected[0] === 0) {
            return res.status(404).json({ msg: 'Terreno no encontrado o ya vendido.' });
        }

        // 2. Obtener la información completa del terreno (para el correo/PDF)
        const landResult = await pool.request()
            .input('landId', sql.Int, landId) // Usamos landId (entero)
            .query('SELECT Code, Size, Price FROM Lands WHERE LandId = @landId'); // Corregir a 'Lands'

        if (landResult.recordset.length === 0) {
            return res.status(404).json({ msg: 'Terreno actualizado, pero no se encontraron sus datos para el correo.' });
        }
        const landData = landResult.recordset[0];


        res.status(200).json({ msg: 'Venta confirmada, estado del terreno actualizado.' });

    } catch (error) {
        console.error('Error en confirmarVenta:', error);
        // Si el error es de base de datos, lo mostramos, si no, mostramos un error genérico
        if (error.originalError && error.originalError.info) {
             return res.status(500).json({ msg: 'Error de BD al procesar la venta.', details: error.originalError.info.message });
        }
        res.status(500).json({ msg: 'Error interno del servidor al procesar la venta.', error: error.message });
    }
};
exports.confirmarVenta = confirmarVenta; // Exportamos la función

// C2. CORRECCIÓN: Exportar TODAS las funciones necesarias
module.exports = {
    crearApartado: exports.crearApartado, 
    getMisApartados: exports.getMisApartados,
    confirmarVenta: exports.confirmarVenta
};









