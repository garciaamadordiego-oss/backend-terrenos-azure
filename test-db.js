const { connectDB } = require('./config/db');

(async () => {
    try {
        const pool = await connectDB();
        const result = await pool.request().query('SELECT GETDATE() as fecha');
        console.log(result.recordset);
        process.exit();
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
})();
