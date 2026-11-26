import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export async function sendReport(res, format, name, title, columns, rows) {
  res.set('Cache-Control', 'private, no-store');
  res.attachment(`${name}.${format}`);
  if (format === 'xlsx') {
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'KKNT Pak Bima';
    const sheet = workbook.addWorksheet(title.slice(0, 31));
    sheet.columns = columns.map(([header, key, width]) => ({ header, key, width: width || 24 }));
    // Strings stay literal cells, never formulas, including user-controlled titles.
    for (const row of rows) sheet.addRow(row);
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF173F35' } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
    res.send(Buffer.from(await workbook.xlsx.writeBuffer()));
    return;
  }
  res.type('application/pdf');
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
  doc.on('error', error => res.destroy(error));
  doc.pipe(res);
  doc.fontSize(18).fillColor('#123724').text(title).moveDown(0.5);
  doc.fontSize(9).fillColor('#333333').text(`Diekspor: ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`).moveDown();
  if (!rows.length) doc.text('Belum ada data.');
  for (const row of rows) {
    if (doc.y > 680) doc.addPage();
    columns.forEach(([label, key]) => doc.fontSize(9).text(`${label}: ${row[key] ?? '-'}`, { width: 510 }));
    doc.moveDown();
  }
  doc.end();
}
