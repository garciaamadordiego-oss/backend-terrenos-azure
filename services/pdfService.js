const pdf = require('html-pdf');

const options = {
    format: 'A4',
    border: {
        top: '20mm',
        right: '15mm',
        bottom: '20mm',
        left: '15mm'
    }
};

const generarPDF = (html) => {
    return new Promise((resolve, reject) => {
        pdf.create(html, options).toBuffer((err, buffer) => {
            if (err) {
                console.error('❌ Error generando PDF:', err);
                return reject(err);
            }
            resolve(buffer);
        });
    });
};

module.exports = generarPDF;

