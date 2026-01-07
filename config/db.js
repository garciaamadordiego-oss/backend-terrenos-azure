const sql = require('mssql');
require('dotenv').config();

const config = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    server: process.env.DB_HOST,
    database: process.env.DB_NAME,
    options: {
        encrypt: false,              // 🔴 LOCAL = false
        trustServerCertificate: true // 🔴 LOCAL = true
    }
};


async function connectDB() {
    try {
        // 🔑 Cerrar conexiones previas si existen
        if (sql.connected) {
            await sql.close();
        }

        const pool = await sql.connect({
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            server: process.env.DB_HOST,
            database: process.env.DB_NAME,
            options: {
                encrypt: false,
                trustServerCertificate: true
            }
        });

        console.log("✅ Conectado a SQL Server");
        return pool;

    } catch (error) {
        console.error("❌ Error conectando a la BD:", error.message);
        throw error;
    }
}


module.exports = { sql, connectDB };
