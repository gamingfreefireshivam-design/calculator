// Pure-JS Local PDF 1.4 Generator + High-DPI Emergency Card PNG Exporter
// Zero network dependencies, works 100% offline.

import { drawQrOnCanvas } from './qr.js';

function pdfEscape(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text, maxChars = 76) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (!words.length) return ['Not provided'];
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars) {
      if (line) lines.push(line.trim());
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line) lines.push(line.trim());
  return lines;
}

export function buildEmergencyPdfBytes(card, docs = [], settings = {}) {
  // Letter / A4 friendly coordinate system: 595 x 842 pt
  const pages = [];
  let ops = [];
  let y = 780;

  const newPage = () => {
    if (ops.length) pages.push(ops.join('\n'));
    ops = [];
    y = 780;
    // Subtle header bar
    ops.push('0.07 0.08 0.11 rg 0 798 595 44 re f');
    ops.push('0.84 0.73 0.51 rg BT /F2 12 Tf 40 814 Td (LIFEPROOF — FAMILY EMERGENCY VAULT) Tj ET');
    ops.push('0.70 0.74 0.80 rg BT /F1 9 Tf 420 815 Td (Private Offline Record) Tj ET');
    y = 768;
  };

  const ensureSpace = (needed = 24) => {
    if (y - needed < 56) newPage();
  };

  const drawHeading = (title) => {
    ensureSpace(34);
    y -= 8;
    ops.push(`0.18 0.36 1.00 rg ${40} ${y} 515 1.2 re f`);
    y -= 16;
    ops.push(`0.05 0.07 0.11 rg BT /F2 13 Tf 40 ${y} Td (${pdfEscape(title)}) Tj ET`);
    y -= 16;
  };

  const drawRow = (label, value) => {
    const lines = wrapText(value || 'Not provided', 64);
    ensureSpace(lines.length * 14 + 8);
    ops.push(`0.32 0.36 0.44 rg BT /F2 10 Tf 40 ${y} Td (${pdfEscape(label)}:) Tj ET`);
    for (let i = 0; i < lines.length; i++) {
      ops.push(`0.06 0.08 0.12 rg BT /F1 10 Tf 180 ${y} Td (${pdfEscape(lines[i])}) Tj ET`);
      y -= 14;
    }
    y -= 2;
  };

  newPage();

  // Title Block
  ops.push(`0.05 0.07 0.11 rg BT /F2 20 Tf 40 ${y} Td (${pdfEscape(card?.fullName || 'Emergency Profile')}) Tj ET`);
  y -= 18;
  ops.push(
    `0.35 0.40 0.48 rg BT /F1 10 Tf 40 ${y} Td (${pdfEscape(
      `Generated locally on ${new Date().toLocaleDateString()} | Emergency Number: ${settings?.emergencyNumber || '911'}`
    )}) Tj ET`
  );
  y -= 24;

  drawHeading('Medical & Identity Profile');
  drawRow('Full Name', card?.fullName);
  drawRow('Date of Birth', card?.dateOfBirth);
  drawRow('Blood Group', card?.bloodGroup);
  drawRow('Allergies', card?.allergies || 'None listed');
  drawRow('Conditions', card?.medicalConditions || 'None listed');
  drawRow('Medications', card?.medications || 'None listed');
  drawRow('Home Address', card?.homeAddress);

  drawHeading('Emergency Contacts');
  const contacts = Array.isArray(card?.emergencyContacts) ? card.emergencyContacts : [];
  if (!contacts.length) {
    drawRow('Primary Contact', 'None listed');
  } else {
    contacts.forEach((c, idx) => {
      drawRow(
        c.isPrimary ? `Primary Contact` : `Contact ${idx + 1}`,
        `${c.name || 'Unnamed'} (${c.relation || 'Family'}) — ${c.phone || 'No phone'}`
      );
    });
  }

  drawHeading('Doctor & Insurance');
  drawRow('Primary Doctor', card?.doctorName ? `${card.doctorName} (${card.doctorPhone || 'No phone'})` : 'Not provided');
  drawRow('Insurance Provider', card?.insuranceProvider);
  drawRow('Policy Number', card?.insuranceNumber);
  drawRow('Emergency Notes', card?.notes);

  drawHeading(`Family Vault Document Checklist (${docs.length})`);
  if (!docs.length) {
    drawRow('Documents', 'No documents added yet');
  } else {
    docs.forEach((d, idx) => {
      const exp = d.expiryDate ? ` | Expires: ${d.expiryDate}` : '';
      drawRow(`${idx + 1}. ${d.category}`, `${d.title}${exp}`);
    });
  }

  // Footer
  ops.push(
    `0.42 0.46 0.54 rg BT /F1 8.5 Tf 40 28 Td (LifeProof — Your data stays on your device. Keep this printed copy in a safe place.) Tj ET`
  );
  pages.push(ops.join('\n'));

  // Build valid PDF 1.4 binary
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj('');
  const pagesId = addObj('');
  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pageIds = [];
  for (const streamText of pages) {
    const streamLen = new TextEncoder().encode(streamText).length;
    const contentId = addObj(`<< /Length ${streamLen} >>\nstream\n${streamText}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

export function buildEmergencyQrText(card, settings) {
  const contacts = Array.isArray(card?.emergencyContacts) ? card.emergencyContacts : [];
  const primary = contacts.find((c) => c.isPrimary) || contacts[0];
  const lines = [
    'LIFEPROOF EMERGENCY CARD',
    `Name: ${card?.fullName || 'Unknown'}`,
    card?.bloodGroup ? `Blood: ${card.bloodGroup}` : null,
    card?.allergies ? `Allergies: ${card.allergies}` : null,
    card?.medications ? `Meds: ${card.medications}` : null,
    primary ? `ICE: ${primary.name} ${primary.phone}` : null,
    card?.doctorName ? `Doctor: ${card.doctorName} ${card.doctorPhone || ''}` : null,
    `Local Emergency: ${settings?.emergencyNumber || '911'}`
  ].filter(Boolean);
  return lines.join('\n');
}

export async function renderEmergencyCardPng(card, settings) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1520;
  const ctx = canvas.getContext('2d');

  // Deep luxury background
  ctx.fillStyle = '#07080A';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer subtle border card
  ctx.fillStyle = '#111318';
  ctx.strokeStyle = '#D6B982';
  ctx.lineWidth = 3;
  roundRect(ctx, 48, 56, 984, 1408, 36);
  ctx.fill();
  ctx.stroke();

  // Header badge
  ctx.fillStyle = '#E53935';
  roundRect(ctx, 92, 106, 280, 46, 23);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('EMERGENCY CARD', 124, 137);

  ctx.fillStyle = '#D6B982';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('LIFEPROOF VAULT', 735, 137);

  // Name & DOB
  ctx.fillStyle = '#F5F7FA';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText((card?.fullName || 'Emergency Profile').slice(0, 26), 92, 232);

  ctx.fillStyle = '#B0B7C3';
  ctx.font = '28px sans-serif';
  ctx.fillText(
    `Blood Group: ${card?.bloodGroup || '—'}   •   DOB: ${card?.dateOfBirth || '—'}`,
    92,
    284
  );

  // Divider
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(92, 322, 896, 2);

  const drawField = (label, value, yPos) => {
    ctx.fillStyle = '#D6B982';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(label.toUpperCase(), 92, yPos);
    ctx.fillStyle = '#F5F7FA';
    ctx.font = '30px sans-serif';
    ctx.fillText((value || 'None listed').slice(0, 48), 92, yPos + 40);
  };

  const contacts = Array.isArray(card?.emergencyContacts) ? card.emergencyContacts : [];
  const primary = contacts.find((c) => c.isPrimary) || contacts[0];

  drawField('Allergies', card?.allergies || 'None listed', 385);
  drawField('Current Medications', card?.medications || 'None listed', 505);
  drawField('Medical Conditions', card?.medicalConditions || 'None listed', 625);
  drawField(
    'Primary Emergency Contact',
    primary ? `${primary.name} (${primary.relation || 'Family'}) — ${primary.phone}` : 'Not set',
    745
  );
  drawField(
    'Doctor & Insurance',
    `${card?.doctorName || '—'} ${card?.doctorPhone || ''} | ${card?.insuranceProvider || '—'}`,
    865
  );

  // QR Box
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, 92, 980, 320, 320, 24);
  ctx.fill();
  drawQrOnCanvas(ctx, buildEmergencyQrText(card, settings), 112, 1000, 280);

  ctx.fillStyle = '#F5F7FA';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Scan for Offline Medical Summary', 448, 1085);
  ctx.fillStyle = '#B0B7C3';
  ctx.font = '26px sans-serif';
  ctx.fillText(`Local Emergency: ${settings?.emergencyNumber || '911'}`, 448, 1140);
  ctx.fillText('Save as lock-screen wallpaper or print', 448, 1188);
  ctx.fillText('for instant responder access.', 448, 1230);

  ctx.fillStyle = '#7C8596';
  ctx.font = '22px sans-serif';
  ctx.fillText('LifeProof — Offline Family Emergency Vault', 92, 1412);

  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Canvas export failed'));
      const buf = await blob.arrayBuffer();
      resolve(new Uint8Array(buf));
    }, 'image/png');
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
