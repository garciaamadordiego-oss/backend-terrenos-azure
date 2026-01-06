const { sql, connectDB } = require('../config/db');
const sendEmail = require('../services/emailService');
const generarQR = require('../utils/generarQR');

const pdf = require('html-pdf');
const util = require('util');
const crearPDF = util.promisify(pdf.create);

const { generarPlantillaVenta } = require('../services/templates');









// 1. DASHBOARD: ESTADÍSTICAS (Gráfica original)
exports.getStats = async (req, res) => {
    try {
        const pool = await connectDB();
        const result = await pool.request().query(`
            SELECT 
                COUNT(*) as Total,
                SUM(CASE WHEN Status = 'Disponible' THEN 1 ELSE 0 END) as Disponibles,
                SUM(CASE WHEN Status = 'Apartado' THEN 1 ELSE 0 END) as Apartados,
                SUM(CASE WHEN Status = 'Vendido' THEN 1 ELSE 0 END) as Vendidos
            FROM Lands
            WHERE IsActive = 1
        `);
        const stats = result.recordset[0];
        res.json({
            total: stats.Total,
            breakdown: [
                { label: 'Disponibles', count: stats.Disponibles, color: '#2ecc71' },
                { label: 'Apartados', count: stats.Apartados, color: '#f1c40f' },
                { label: 'Vendidos', count: stats.Vendidos, color: '#e74c3c' }
            ]
        });
    } catch (error) {
        console.error("Error stats:", error);
        res.status(500).json({ msg: 'Error al obtener estadísticas' });
    }
};




/* ======================================================
   1. CONFIRMAR VENTA (ADMIN)
====================================================== */
/* ======================================================
   CONFIRMAR VENTA (ADMIN)
====================================================== */
exports.confirmarVenta = async (req, res) => {
    const { reservationId, landId } = req.body;

    if (!reservationId || !landId) {
        return res.status(400).json({ msg: 'Datos incompletos' });
    }

    const pool = await connectDB();
    const transaction = new sql.Transaction(pool);

    try {
        // 1️⃣ Iniciar transacción
        await transaction.begin();
        const request = new sql.Request(transaction);

        // 2️⃣ Actualizar estados (compatibles con CHECK)
        await request.query(`
            UPDATE Lands
            SET Status = 'VENDIDO', UpdatedAt = GETDATE()
            WHERE LandId = ${landId};

            UPDATE Reservations
            SET Status = 'FINALIZADA'
            WHERE ReservationId = ${reservationId};
        `);

        await transaction.commit();

        // 3️⃣ Obtener información del comprador
        const result = await pool.request().query(`
            SELECT 
                u.FullName,
                u.Email,
                l.Code,
                l.Price
            FROM Reservations r
            JOIN Users u ON r.UserId = u.UserId
            JOIN Lands l ON r.LandId = l.LandId
            WHERE r.ReservationId = ${reservationId}
        `);

        const info = result.recordset[0];

        if (!info) {
            return res.json({
                msg: 'Venta confirmada, pero no se encontró información para correo'
            });
        }

        // 4️⃣ Generar QR
        const datosQR = `
VENTA CONFIRMADA
Terreno: ${info.Code}
Cliente: ${info.FullName}
Precio: $${info.Price}
Fecha: ${new Date().toLocaleString('es-MX')}
        `;
        const qrBase64 = await generarQR(datosQR);

        // 5️⃣ Generar HTML del PDF (PLANTILLA FORMAL)
        const { fullHtml, bodyHtml } = generarPlantillaVenta({
            BuyerFullName: info.FullName,
            Code: info.Code,
            Final_Price: info.Price,
            Date_Sold: new Date(),
            QR: qrBase64
        });

        // 6️⃣ Crear PDF
        const pdfBuffer = await new Promise((resolve, reject) => {
            pdf.create(fullHtml, { format: 'A4' }).toBuffer((err, buffer) => {
                if (err) reject(err);
                else resolve(buffer);
            });
        });

        // 7️⃣ Enviar correo con PDF adjunto
        await sendEmail({
            to: info.Email,
            subject: `📄 Venta confirmada - Terreno ${info.Code}`,
            html: bodyHtml,
            attachments: [
                {
                    filename: `venta-${info.Code}.pdf`,
                    content: pdfBuffer,
                    contentType: 'application/pdf'
                }
            ]
        });

        // 8️⃣ Respuesta final
        res.json({
            msg: 'Venta confirmada y correo enviado correctamente'
        });

    } catch (error) {
        console.error('❌ Error al confirmar venta:', error);

        try {
            await transaction.rollback();
        } catch {}

        res.status(500).json({ msg: 'Error al confirmar la venta' });
    }
};


/* ======================================================
   2. RESERVAS PENDIENTES (DASHBOARD)
====================================================== */
exports.getPendingReservations = async (req, res) => {
    try {
        const pool = await connectDB();
        const result = await pool.request().query(`
            SELECT
                r.ReservationId,
                r.ExpiresAt,
                u.FullName,
                u.Email,
                l.Code,
                l.Price,
                l.LandId
            FROM Reservations r
            JOIN Users u ON r.UserId = u.UserId
            JOIN Lands l ON r.LandId = l.LandId
            WHERE r.Status = 'ACTIVA'
            ORDER BY r.CreatedAt ASC
        `);

        res.json(result.recordset);
    } catch (error) {
        console.error('Error obteniendo reservas:', error);
        res.status(500).json({ msg: 'Error al obtener reservas' });
    }
};


//FUNCION DE DINERO RECAUDADO SOLO TERRENOS VENDIDOS
exports.getTotalRecaudado = async (req, res) => {
  try {
    const pool = await connectDB();

    const result = await pool.request().query(`
      SELECT SUM(Price) AS Total
      FROM Lands
      WHERE Status = 'Vendido'
    `);

    res.json({
      total: result.recordset[0].Total || 0
    });

  } catch (error) {
    console.error('Error total recaudado:', error);
    res.status(500).json({ msg: 'Error al calcular total recaudado' });
  }
};



// 4. CRUD: OBTENER TODOS LOS TERRENOS
exports.getAllLandsAdmin = async (req, res) => {
    try {
        const pool = await connectDB();
        const result = await pool.request().query('SELECT * FROM Lands ORDER BY Code ASC');
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ msg: 'Error al obtener terrenos' });
    }
};

// 5. CRUD: CREAR NUEVO TERRENO
exports.createLand = async (req, res) => {
    const { code, size, price, geoJsonData } = req.body;
    try {
        const pool = await connectDB();
        await pool.request()
            .input('Code', sql.NVarChar, code)
            .input('Size', sql.Decimal(10,2), size)
            .input('Price', sql.Decimal(18,2), price)
            .input('GeoJsonData', sql.NVarChar, geoJsonData)
            .query(`INSERT INTO Lands (Code, Size, Price, GeoJsonData, Status, IsActive) 
                    VALUES (@Code, @Size, @Price, @GeoJsonData, 'Disponible', 1)`);
        res.json({ msg: 'Terreno creado correctamente' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ msg: 'Error al crear terreno' });
    }
};

// 6. CRUD: EDITAR TERRENO
exports.updateLand = async (req, res) => {
    const { landId } = req.params;
    const { code, price, status, isActive } = req.body; 
    try {
        const pool = await connectDB();
        await pool.request()
            .input('LandId', sql.Int, landId)
            .input('Code', sql.NVarChar, code)
            .input('Price', sql.Decimal(18,2), price)
            .input('Status', sql.NVarChar, status)
            .input('IsActive', sql.Bit, isActive)
            .query(`UPDATE Lands 
                    SET Code=@Code, Price=@Price, Status=@Status, IsActive=@IsActive, UpdatedAt=GETDATE()
                    WHERE LandId=@LandId`);
        res.json({ msg: 'Terreno actualizado' });
    } catch (error) {
        res.status(500).json({ msg: 'Error al actualizar' });
    }
};

// 7. REPORTE: TODAS LAS RESERVAS
exports.getAllReservations = async (req, res) => {
    try {
        const pool = await connectDB();
        const result = await pool.request().query(`
            SELECT r.ReservationId, r.CreatedAt, r.Status as ReservaStatus,
                   u.FullName, u.Email,
                   l.Code, l.Price
            FROM Reservations r
            JOIN Users u ON r.UserId = u.UserId
            JOIN Lands l ON r.LandId = l.LandId
            ORDER BY r.CreatedAt DESC
        `);
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ msg: 'Error obteniendo reporte' });
    }
};

// 8. NUEVO REQUISITO: JSON PLANO PARA DASHBOARD API
// (Esta es la función que te faltaba y causaba el error)
exports.getLandsStatus = async (req, res) => {
    try {
        const pool = await connectDB();
        
        const result = await pool.request().query(`
            SELECT 
                COUNT(*) as Total,
                SUM(CASE WHEN Status = 'Disponible' THEN 1 ELSE 0 END) as Disponibles,
                SUM(CASE WHEN Status = 'Apartado' THEN 1 ELSE 0 END) as Apartados,
                SUM(CASE WHEN Status = 'Vendido' THEN 1 ELSE 0 END) as Vendidos
            FROM Lands
            WHERE IsActive = 1
        `);

        const stats = result.recordset[0];

        res.json({
            disponible: stats.Disponibles || 0,
            apartado: stats.Apartados || 0,
            vendido: stats.Vendidos || 0,
            total: stats.Total || 0
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ msg: 'Error al obtener status' });
    }
};