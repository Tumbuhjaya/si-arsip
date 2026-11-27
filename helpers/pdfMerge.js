const { PDFDocument } = require('pdf-lib');
const fs = require('fs');
const path = require('path');

/**
 * Combine multiple PDF files into a single PDF
 * @param {Array<string>} pdfPaths - Array of absolute paths to PDF files
 * @param {string} outputPath - Absolute path for the combined PDF output
 * @returns {Promise<void>}
 */
async function combinePdfs(pdfPaths, outputPath) {
    try {
        if (!pdfPaths || pdfPaths.length === 0) {
            throw new Error('No PDF files provided for merging');
        }

        // Filter out non-existent files
        const existingPdfs = pdfPaths.filter(pdfPath => 
            fs.existsSync(pdfPath) && 
            path.extname(pdfPath).toLowerCase() === '.pdf'
        );

        if (existingPdfs.length === 0) {
            throw new Error('No valid PDF files found for merging');
        }

        // Create a new PDF document
        const combinedPdf = await PDFDocument.create();

        // Process each PDF file
        for (const pdfPath of existingPdfs) {
            const pdfBytes = fs.readFileSync(pdfPath);
            const pdf = await PDFDocument.load(pdfBytes);
            const copiedPages = await combinedPdf.copyPages(pdf, pdf.getPageIndices());
            copiedPages.forEach(page => {
                combinedPdf.addPage(page);
            });
        }

        // Save the combined PDF
        const combinedPdfBytes = await combinedPdf.save();
        fs.writeFileSync(outputPath, combinedPdfBytes);

        return true;
    } catch (error) {
        console.error('Error combining PDFs:', error);
        throw error;
    }
}

module.exports = { combinePdfs };