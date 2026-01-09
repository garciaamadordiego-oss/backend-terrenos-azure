const { sql, connectDB } = require('../config/db');
const sendEmail = require('../services/emailService');
const generarQR = require('../utils/generarQr');
const { generarPlantillaVenta } = require('../services/templates');
const generarPDF = require('../services/pdfService');



// ─────────────────────────────────────────────
// 1. CREAR APARTADO (SIN CAMBIOS)
// ─────────────────────────────────────────────
exports.crearApartado = async (req, res) => {

    const { landId } = req.body;
    const userId = req.user.id;

    console.log('🟡 crearApartado ejecutado');
    console.log('🧾 UserId:', userId, 'LandId:', landId);

    if (!landId) {
        return res.status(400).json({ msg: 'Falta el ID del terreno' });
    }

    try {
        const pool = await connectDB();

        // 1️⃣ Ejecutar el SP
        await pool.request()
            .input('UserId', sql.Int, userId)
            .input('LandId', sql.Int, landId)
            .execute('sp_ApartarTerreno');

        // 2️⃣ Obtener info para el correo
        const result = await pool.request()
            .input('UserId', sql.Int, userId)
            .input('LandId', sql.Int, landId)
            .query(`
                SELECT TOP 1
                    u.Email,
                    u.FullName,
                    l.Code
                FROM Reservations r
                INNER JOIN Users u ON r.UserId = u.UserId
                INNER JOIN Lands l ON r.LandId = l.LandId
                WHERE r.UserId = @UserId AND r.LandId = @LandId
                ORDER BY r.CreatedAt DESC
            `);

        const info = result.recordset[0];

 // 3️⃣ Calcular cita automática (2 días después a las 12:00 PM)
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

// 4️⃣ Enviar correo con información completa
if (info && info.Email) {
    try {
        console.log('📧 Enviando correo de apartado a:', info.Email);

        await sendEmail({
            to: info.Email,
            subject: `📍 Apartado confirmado - Terreno ${info.Code}`,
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

        console.log('📧 Correo con cita enviado correctamente');

    } catch (emailError) {
        console.error('❌ Error enviando correo de apartado:', emailError.message);
    }
}


        // 4️⃣ Respuesta final
        return res.status(200).json({
            success: true,
            msg: 'Terreno apartado correctamente. Correo enviado.'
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


// ─────────────────────────────────────────────
// 2. HISTORIAL DE APARTADOS
// ─────────────────────────────────────────────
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
                    l.LandId,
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


// ─────────────────────────────────────────────
// 3. CONFIRMAR VENTA (ADMIN) — SE DEJA
// ─────────────────────────────────────────────
exports.confirmarVenta = async (req, res) => {
    console.log('🟢 confirmacion de venta iniciada', req.body);

    const { landId, plan } = req.body;
    const userId = req.user.id;

    if (!landId || !plan) {
        return res.status(400).json({ msg: 'Datos incompletos para la compra' });
    }

    try {
        const pool = await connectDB();

        // 1️⃣ Obtener usuario
        const userResult = await pool.request()
            .input('UserId', sql.Int, userId)
            .query(`SELECT FullName, Email FROM Users WHERE UserId = @UserId`);

        const user = userResult.recordset[0];
        if (!user) {
            return res.status(404).json({ msg: 'Usuario no encontrado' });
        }

        console.log('📧 Enviando correo a:', user.Email);

        // 2️⃣ Obtener terreno
        const landResult = await pool.request()
            .input('LandId', sql.Int, landId)
            .query(`SELECT Code, Size, Price FROM Lands WHERE LandId = @LandId`);

        const land = landResult.recordset[0];
        if (!land) {
            return res.status(404).json({ msg: 'Terreno no encontrado' });
        }

        // 3️⃣ Marcar como vendido
        await pool.request()
            .input('LandId', sql.Int, landId)
            .query(`
                UPDATE Lands
                SET Status = 'Vendido', UpdatedAt = GETDATE()
                WHERE LandId = @LandId
            `);

        // 4️⃣ Generar QR
        const qrText = `Compra terreno ${land.Code} - Cliente ${user.FullName}`;
        const qr = await generarQR(qrText);

        // 5️⃣ Generar PDF
        const { fullHtml, bodyHtml } = generarPlantillaVenta({
            BuyerFullName: user.FullName,
            Code: land.Code,
            Final_Price: land.Price,
            Date_Sold: new Date(),
            QR: qr,
            Plan: plan
        });

        const pdfBuffer = await generarPDF(fullHtml);

        // 6️⃣ Enviar correo
        try {
            await sendEmail({
                to: user.Email,
                subject: `✅ Confirmación de compra - Terreno ${land.Code}`,
                html: bodyHtml,
                attachments: [{
                    filename: `Contrato_${land.Code}.pdf`,
                    content: pdfBuffer
                }]
            });

            console.log('📧 Correo enviado correctamente');

        } catch (mailError) {
            console.error('❌ Error enviando correo:', mailError.message);
        }

        res.json({
            success: true,
            msg: 'Compra confirmada y correo enviado'
        });

    } catch (error) {
        console.error('❌ Error en confirmarVenta:', error);
        res.status(500).json({ msg: 'Error al procesar la compra' });
    }
};



// ─────────────────────────────────────────────
// 4. CONFIRMAR VENTA DESDE CLIENTE (NUEVO)
// ─────────────────────────────────────────────
exports.confirmarVentaCliente = async (req, res) => {
    const { landId, plan } = req.body;
    const userId = req.user.id;

    if (!landId || !plan) {
        return res.status(400).json({ msg: 'Datos incompletos para la compra' });
    }

    try {
        const pool = await connectDB();

        // 1️⃣ Validar terreno disponible
        const landResult = await pool.request()
            .input('LandId', sql.Int, landId)
            .query(`SELECT * FROM Lands WHERE LandId = @LandId AND Status = 'Disponible'`);

        if (landResult.recordset.length === 0) {
            return res.status(409).json({ msg: 'Este terreno ya no está disponible' });
        }

        const land = landResult.recordset[0];

        // 2️⃣ Marcar como vendido
        await pool.request()
            .input('LandId', sql.Int, landId)
            .query(`
                UPDATE Lands
                SET Status = 'Vendido',
                    UpdatedAt = GETDATE()
                WHERE LandId = @LandId
            `);

        // 3️⃣ Obtener comprador
        const userResult = await pool.request()
            .input('UserId', sql.Int, userId)
            .query(`SELECT FullName, Email FROM Users WHERE UserId = @UserId`);

        const user = userResult.recordset[0];

        // 4️⃣ Generar QR
        const qrText = `Terreno ${land.Code} | Plan ${plan} cuotas`;
        const qr = await generarQR(qrText);

        // 5️⃣ Generar PDF + correo
        const { fullHtml, bodyHtml } = generarPlantillaVenta({
            BuyerFullName: user.FullName,
            Email: user.Email,
            Code: land.Code,
            Final_Price: land.Price,
            Date_Sold: new Date(),
            QR: qr,
            Plan: plan
        });

       // 🧾 Generar PDF real
const pdfBuffer = await generarPDF(
    fullHtml,
    `Contrato_${land.Code}.pdf`
);

// 📧 Enviar correo con PDF adjunto
await sendEmail({
    to: user.Email,
    subject: `🏠 Compra confirmada - Terreno ${land.Code}`,
    html: bodyHtml,
    attachments: [
        {
            filename: `Contrato_${land.Code}.pdf`,
            content: pdfBuffer
        }
    ]
});


        res.json({
            success: true,
            msg: 'Compra confirmada correctamente'
        });

    } catch (error) {
        console.error('Error confirmarVentaCliente:', error);
        res.status(500).json({ msg: 'Error al procesar la compra' });
    }
};


// ─────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────
module.exports = {
    crearApartado: exports.crearApartado,
    getMisApartados: exports.getMisApartados,
    confirmarVenta: exports.confirmarVenta,
    confirmarVentaCliente: exports.confirmarVentaCliente
};





