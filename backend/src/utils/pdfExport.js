'use strict';

/**
 * Pure zero-dependency binary PDF 1.4 generator for printable Lab Sets & Lab Marks reports,
 * plus Excel SpreadsheetML (.xls) and CSV exporters.
 */

function pdfEscape(str) {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text, maxChars = 92) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/**
 * Builds a genuine multi-page PDF 1.4 Buffer with title, subtitle, and structured rows/sections.
 * @param {{ title: string, subtitle?: string, lines: Array<{ text: string, bold?: boolean, size?: number, gap?: number }> }} doc
 * @returns {Buffer}
 */
function buildSimplePdf({ title, subtitle = '', lines = [], footerLabel = 'CampusReady Report' }) {
  const pageWidth = 595;  // A4 pt
  const pageHeight = 842; // A4 pt
  const marginX = 42;
  const topY = 795;
  const bottomY = 48;

  const flat = [];
  flat.push({ text: title || 'CampusReady Report', bold: true, size: 15, gap: 6 });
  if (subtitle) flat.push({ text: subtitle, bold: false, size: 9.5, gap: 10 });
  flat.push({ text: '-'.repeat(92), bold: false, size: 8.5, gap: 8 });

  for (const entry of lines) {
    const size = entry.size || 9.5;
    const maxChars = size >= 12 ? 70 : size >= 10 ? 88 : 96;
    const wrapped = wrapText(entry.text, maxChars);
    wrapped.forEach((lineText, idx) => {
      flat.push({
        text: lineText,
        bold: Boolean(entry.bold),
        size,
        gap: idx === wrapped.length - 1 ? (entry.gap ?? 3) : 1
      });
    });
  }

  // Paginate lines across A4 pages
  const pages = [];
  let curPage = [];
  let y = topY;
  for (const item of flat) {
    const step = item.size + 3 + (item.gap || 0);
    if (y - step < bottomY && curPage.length) {
      pages.push(curPage);
      curPage = [];
      y = topY;
    }
    curPage.push({ ...item, y });
    y -= step;
  }
  if (curPage.length || !pages.length) pages.push(curPage);

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold, then per-page [contentObj, pageObj]
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  addObj(''); // 1 Catalog placeholder
  addObj(''); // 2 Pages placeholder
  const fontRegular = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBold = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pageIds = [];
  pages.forEach((pageLines, pageIdx) => {
    const ops = ['BT'];
    for (const l of pageLines) {
      const f = l.bold ? '/F2' : '/F1';
      ops.push(`${f} ${l.size} Tf`);
      ops.push(`1 0 0 1 ${marginX} ${l.y.toFixed(1)} Tm`);
      ops.push(`(${pdfEscape(l.text)}) Tj`);
    }
    // Page footer
    ops.push('/F1 8 Tf');
    ops.push(`1 0 0 1 ${marginX} 26 Tm`);
    ops.push(`(${pdfEscape(footerLabel)} - Page ${pageIdx + 1} of ${pages.length}) Tj`);
    ops.push('ET');
    const stream = ops.join('\n');
    const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  });

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  let bytePos = Buffer.byteLength(chunks[0], 'utf8');

  objects.forEach((body, idx) => {
    offsets.push(bytePos);
    const entry = `${idx + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(entry);
    bytePos += Buffer.byteLength(entry, 'utf8');
  });

  const xrefPos = bytePos;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  return Buffer.from(chunks.join(''), 'utf8');
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
function buildCsv(headers, rows) {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

const xmlEsc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Generates an Excel 2003 SpreadsheetML (.xls) workbook compatible with Excel, LibreOffice, and Google Sheets.
 */
function buildExcelXml(sheetName, headers, rows) {
  const safeName = xmlEsc(String(sheetName || 'LabMarks').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'LabMarks');
  const headerXml = `<Row ss:StyleID="hdr">${headers
    .map((h) => `<Cell><Data ss:Type="String">${xmlEsc(h)}</Data></Cell>`)
    .join('')}</Row>`;
  const rowsXml = rows
    .map(
      (r) =>
        `<Row>${r
          .map((cell) => {
            const isNum = typeof cell === 'number' && Number.isFinite(cell);
            return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEsc(cell)}</Data></Cell>`;
          })
          .join('')}</Row>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default"><Font ss:FontName="Calibri" ss:Size="11"/></Style>
  <Style ss:ID="hdr"><Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/><Interior ss:Color="#EEF2FF" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="${safeName}">
  <Table>
   ${headerXml}
   ${rowsXml}
  </Table>
 </Worksheet>
</Workbook>`;
}

// Pure zero-dependency CRC32 & uncompressed STORE PKZIP archive builder
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Packs an array of { name: string, data: Buffer | string } into a valid PKZIP (.zip) Buffer.
 */
function buildZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(String(file.name || 'file.bin').replace(/[^\w.\-/]/g, '_'), 'utf8');
    const dataBuf = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data ?? ''), 'utf8');
    const crc = crc32(dataBuf);
    const size = dataBuf.length;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // Local file header signature
    local.writeUInt16LE(20, 4);         // Version needed
    local.writeUInt16LE(0, 6);          // Flags
    local.writeUInt16LE(0, 8);          // Compression = STORE
    local.writeUInt16LE(0, 10);         // Mod time
    local.writeUInt16LE(0, 12);         // Mod date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, nameBuf, dataBuf);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // Central dir signature
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(size, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

/**
 * Generates a print-ready A4 Landscape (842 x 595 pt) PDF 1.4 containing one or more
 * formal Semester Certificates (1 certificate per page).
 * @param {Array<{
 *   institution_name?: string,
 *   department?: string,
 *   certificate_title?: string,
 *   student_name: string,
 *   reg_no: string,
 *   section?: string,
 *   course_title?: string,
 *   semester_label?: string,
 *   academic_year?: string,
 *   body_text: string,
 *   grade_note?: string,
 *   certificate_no?: string,
 *   issue_date?: string,
 *   signatory_1_name?: string,
 *   signatory_1_title?: string,
 *   signatory_2_name?: string,
 *   signatory_2_title?: string,
 *   is_preview?: boolean
 * }>} certs
 * @returns {Buffer}
 */
function buildCertificatePdf(certs = []) {
  const list = Array.isArray(certs) && certs.length ? certs : [];
  if (!list.length) {
    return buildSimplePdf({ title: 'No Certificates', lines: [{ text: 'No released certificates found.' }] });
  }

  const W = 842; // A4 Landscape width
  const H = 595; // A4 Landscape height

  const approxWidth = (text, size, bold = false) => {
    const factor = bold ? 0.545 : 0.505;
    return String(text || '').length * size * factor;
  };

  const centerTextOps = (text, y, size, font, rgb = '0.06 0.11 0.22') => {
    const clean = String(text || '').replace(/[^\x20-\x7E]/g, ' ').trim();
    if (!clean) return [];
    const w = approxWidth(clean, size, font === '/F2' || font === '/F4');
    const x = Math.max(54, (W - w) / 2);
    return [
      `${rgb} rg`,
      'BT',
      `${font} ${size} Tf`,
      `1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm`,
      `(${pdfEscape(clean)}) Tj`,
      'ET'
    ];
  };

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  addObj(''); // 1 Catalog
  addObj(''); // 2 Pages
  const fHelv = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fHelvB = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const fTimes = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>');
  const fTimesB = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>');

  const pageIds = [];

  for (const c of list) {
    const ops = [];

    // Subtle warm ivory backdrop
    ops.push('0.992 0.988 0.976 rg');
    ops.push(`0 0 ${W} ${H} re f`);

    // Outer deep navy border
    ops.push('0.06 0.11 0.22 RG');
    ops.push('3.5 w');
    ops.push(`24 24 ${W - 48} ${H - 48} re S`);

    // Inner antique gold border
    ops.push('0.72 0.53 0.16 RG');
    ops.push('1.2 w');
    ops.push(`34 34 ${W - 68} ${H - 68} re S`);

    // Subtle top accent band inside frame
    ops.push('0.06 0.11 0.22 rg');
    ops.push(`34 ${H - 44} ${W - 68} 10 re f`);

    // Corner gold squares
    ops.push('0.72 0.53 0.16 rg');
    ops.push('30 30 8 8 re f');
    ops.push(`${W - 38} 30 8 8 re f`);
    ops.push(`30 ${H - 38} 8 8 re f`);
    ops.push(`${W - 38} ${H - 38} 8 8 re f`);

    // Institution & Department
    ops.push(...centerTextOps(String(c.institution_name || 'CAMPUSREADY INSTITUTE OF TECHNOLOGY').toUpperCase(), 512, 14.5, '/F2', '0.06 0.11 0.22'));
    ops.push(...centerTextOps(c.department || 'Department of Computer Science & Engineering', 492, 11, '/F1', '0.32 0.38 0.48'));

    // Gold divider line
    ops.push('0.72 0.53 0.16 RG');
    ops.push('1.0 w');
    ops.push('240 478 m 602 478 l S');

    // Certificate Title
    ops.push(...centerTextOps(String(c.certificate_title || 'Certificate of Semester Completion').toUpperCase(), 440, 22, '/F4', '0.06 0.11 0.22'));

    // Subtitle
    ops.push(...centerTextOps('THIS IS TO PROUDLY CERTIFY THAT', 406, 10, '/F2', '0.72 0.53 0.16'));

    // Student Name
    ops.push(...centerTextOps(c.student_name || 'Student Name', 362, 27, '/F4', '0.06 0.11 0.22'));

    // Subtle underline under student name
    ops.push('0.78 0.82 0.88 RG');
    ops.push('0.8 w');
    ops.push('220 350 m 622 350 l S');

    // Reg No & Section line
    const metaParts = [
      c.reg_no ? `Reg. No: ${c.reg_no}` : '',
      c.section ? `Section: ${c.section}` : '',
      c.academic_year ? `AY: ${c.academic_year}` : ''
    ].filter(Boolean);
    ops.push(...centerTextOps(metaParts.join('   |   '), 328, 10.5, '/F2', '0.28 0.34 0.44'));

    // Wrapped Body Paragraph
    const bodyLines = wrapText(c.body_text || '', 84).slice(0, 5);
    let bodyY = 290;
    for (const line of bodyLines) {
      ops.push(...centerTextOps(line, bodyY, 12, '/F3', '0.15 0.20 0.28'));
      bodyY -= 20;
    }

    // Course / Semester highlight pill text
    if (c.course_title || c.semester_label) {
      const courseLine = [c.course_title, c.semester_label].filter(Boolean).join('  -  ');
      ops.push(...centerTextOps(courseLine, Math.min(bodyY - 6, 206), 11.5, '/F2', '0.06 0.11 0.22'));
    }

    if (c.grade_note) {
      ops.push(...centerTextOps(c.grade_note, 184, 10.5, '/F2', '0.10 0.46 0.28'));
    }

    // Preview watermark banner if preview mode
    if (c.is_preview) {
      ops.push(...centerTextOps('[ PREVIEW DRAFT - NOT YET RELEASED ]', 162, 9.5, '/F2', '0.75 0.22 0.18'));
    }

    // Signature Lines (Left & Right)
    ops.push('0.20 0.26 0.36 RG');
    ops.push('0.9 w');
    ops.push('90 112 m 270 112 l S');
    ops.push('572 112 m 752 112 l S');

    // Left Signatory
    const drawAt = (text, centerX, y, size, font, rgb) => {
      const clean = String(text || '').replace(/[^\x20-\x7E]/g, ' ').trim();
      if (!clean) return;
      const w = approxWidth(clean, size, font === '/F2' || font === '/F4');
      const x = Math.max(46, centerX - w / 2);
      ops.push(`${rgb} rg`, 'BT', `${font} ${size} Tf`, `1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm`, `(${pdfEscape(clean)}) Tj`, 'ET');
    };

    drawAt(c.signatory_1_name || 'Course Coordinator', 180, 94, 11, '/F2', '0.06 0.11 0.22');
    drawAt(c.signatory_1_title || 'Faculty Coordinator', 180, 78, 9.5, '/F1', '0.38 0.44 0.54');

    // Center Certificate ID & Issue Date
    drawAt(c.certificate_no ? `Certificate ID: ${c.certificate_no}` : 'Certificate ID: PREVIEW', W / 2, 100, 9.5, '/F2', '0.32 0.38 0.48');
    drawAt(c.issue_date ? `Issued on: ${c.issue_date}` : '', W / 2, 84, 9.5, '/F1', '0.38 0.44 0.54');

    // Right Signatory
    drawAt(c.signatory_2_name || 'Head of Department', 662, 94, 11, '/F2', '0.06 0.11 0.22');
    drawAt(c.signatory_2_title || 'Department Chair', 662, 78, 9.5, '/F1', '0.38 0.44 0.54');

    const stream = ops.join('\n');
    const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${fHelv} 0 R /F2 ${fHelvB} 0 R /F3 ${fTimes} 0 R /F4 ${fTimesB} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  let bytePos = Buffer.byteLength(chunks[0], 'utf8');

  objects.forEach((body, idx) => {
    offsets.push(bytePos);
    const entry = `${idx + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(entry);
    bytePos += Buffer.byteLength(entry, 'utf8');
  });

  const xrefPos = bytePos;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  return Buffer.from(chunks.join(''), 'utf8');
}

module.exports = {
  buildSimplePdf,
  buildCertificatePdf,
  buildCsv,
  buildExcelXml,
  buildZipBuffer
};
