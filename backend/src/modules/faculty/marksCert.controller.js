'use strict';

const svc = require('./marksCert.service');

const handle = (fn, fallback) => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent && out !== undefined) res.json(out);
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message });
    console.error(fallback, err);
    res.status(500).json({ error: fallback });
  }
};

const sendFile = (out, res, inline = false) => {
  res.setHeader('Content-Type', out.contentType);
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${out.filename}"`);
  res.send(out.body);
};

const facScope = (req) => ({ ...(req.fac || { admin: Boolean(req.user?.is_admin), classes: [] }), user: req.user });

// Internal Marks (Faculty)
exports.listMarkSheets = handle((req) => svc.listMarkSheets(facScope(req), req.query), 'Failed to load internal mark sheets');
exports.createMarkSheet = handle(async (req, res) => {
  const out = await svc.createMarkSheet(req.body, facScope(req));
  res.status(201).json(out);
}, 'Failed to create internal mark sheet');
exports.getMarkSheetDetail = handle((req) => svc.getMarkSheetDetail(req.params.id, facScope(req)), 'Failed to load mark sheet');
exports.updateMarkSheet = handle((req) => svc.updateMarkSheet(req.params.id, req.body, facScope(req)), 'Failed to update mark sheet');
exports.deleteMarkSheet = handle((req) => svc.deleteMarkSheet(req.params.id, facScope(req)), 'Failed to delete mark sheet');
exports.saveMarkRow = handle((req) => svc.saveMarkRow(req.params.id, req.params.userId, req.body, facScope(req)), 'Failed to save student marks');
exports.importMarkSheet = handle((req) => svc.importMarkSheet(req.params.id, req.body?.content ?? req.body?.text, facScope(req)), 'Failed to import marks');
exports.exportMarkSheetExcel = handle(async (req, res) => {
  const out = await svc.exportMarkSheetExcel(req.params.id, facScope(req));
  sendFile(out, res, false);
}, 'Failed to export marks sheet');

// Penalties (Faculty-only — NEVER exposed to student routes)
exports.listPenalties = handle((req) => svc.listPenalties(facScope(req), req.query), 'Failed to load penalties');
exports.createPenalty = handle(async (req, res) => {
  const out = await svc.createPenalty(req.body, facScope(req));
  res.status(201).json(out);
}, 'Failed to add penalty');
exports.updatePenalty = handle((req) => svc.updatePenalty(req.params.id, req.body, facScope(req)), 'Failed to update penalty');
exports.deletePenalty = handle((req) => svc.deletePenalty(req.params.id, facScope(req)), 'Failed to delete penalty');

// Semester Certificates (Faculty)
exports.getCertificateSectionData = handle((req) => svc.getCertificateSectionData(req.params.classId, facScope(req)), 'Failed to load section certificates');
exports.saveCertificateConfig = handle((req) => svc.saveCertificateConfig(req.params.classId, req.body, facScope(req)), 'Failed to save certificate details');
exports.previewCertificatePdf = handle(async (req, res) => {
  const out = await svc.previewCertificatePdf(req.params.classId, req.query, facScope(req));
  sendFile(out, res, req.query.download !== '1');
}, 'Failed to preview certificate PDF');
exports.releaseCertificates = handle((req) => svc.releaseCertificates(req.params.classId, req.body, facScope(req)), 'Failed to release certificates');
exports.withdrawCertificates = handle((req) => svc.withdrawCertificates(req.params.classId, req.body, facScope(req)), 'Failed to withdraw certificates');
exports.downloadSingleCertificatePdf = handle(async (req, res) => {
  const out = await svc.downloadSingleCertificatePdf(req.params.classId, req.params.userId, facScope(req));
  sendFile(out, res, req.query.inline === '1');
}, 'Failed to download certificate PDF');
exports.downloadAllCertificatesPdf = handle(async (req, res) => {
  const out = await svc.downloadAllCertificatesPdf(req.params.classId, facScope(req));
  sendFile(out, res, false);
}, 'Failed to download all certificates PDF');
exports.downloadAllCertificatesZip = handle(async (req, res) => {
  const out = await svc.downloadAllCertificatesZip(req.params.classId, facScope(req));
  sendFile(out, res, false);
}, 'Failed to download all certificates ZIP');

// Student Portal (Strictly own published marks & own released certificates — ZERO penalties!)
exports.getStudentInternalMarks = handle((req) => svc.getStudentInternalMarks(req.user.id), 'Failed to load your internal marks');
exports.listStudentCertificates = handle((req) => svc.listStudentCertificates(req.user.id), 'Failed to load your certificates');
exports.downloadStudentCertificatePdf = handle(async (req, res) => {
  const out = await svc.downloadStudentCertificatePdf(req.params.id, req.user.id);
  sendFile(out, res, req.query.inline === '1');
}, 'Failed to download certificate');
