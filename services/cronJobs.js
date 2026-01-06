const cron = require('node-cron');
const { connectDB } = require('../config/db');

// Se ejecuta cada minuto
const iniciarTareaLiberacion = () => {
    cron.schedule('* * * * *', async () => {
        console.log('⏳ Revisando reservas vencidas...');

        try {
            const pool = await connectDB();

            // 1. Marcar reservas vencidas como EXPIRADAS
            const result = await pool.request().query(`
                UPDATE Reservations
                SET Status = 'EXPIRADA'
                WHERE Status = 'ACTIVA'
                  AND ExpiresAt < GETDATE();
            `);

            // 2. Liberar terrenos asociados
            await pool.request().query(`
                UPDATE Lands
                SET Status = 'DISPONIBLE',
                    UpdatedAt = GETDATE()
                WHERE LandId IN (
                    SELECT LandId
                    FROM Reservations
                    WHERE Status = 'EXPIRADA'
                );
            `);

            if (result.rowsAffected[0] > 0) {
                console.log(
                    `♻️ ${result.rowsAffected[0]} reserva(s) expirada(s) y terrenos liberados.`
                );
            }

        } catch (error) {
            console.error('❌ Error en cron job:', error.message);
        }
    });
};

module.exports = iniciarTareaLiberacion;
