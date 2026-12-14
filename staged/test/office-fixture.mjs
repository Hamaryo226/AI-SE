// A small PDF with one rectangle per page. For parser tests only.
export function pdfSample(pages=2) {
  if (!Number.isInteger(pages) || pages < 1 || pages > 1000) throw RangeError('pages')
  const kids = Array.from({length:pages}, (_,i) => (i*2+3)+' 0 R')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count '+pages+' /Kids ['+kids.join(' ')+'] >>'
  ]
  for (let i=0;i<pages;i++) {
    const commands = '10 '+(i+20)+' 50 50 re f\n'
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 1200] /Resources <<>> /Contents '+(i*2+4)+' 0 R >>',
      '<< /Length '+commands.length+' >>\nstream\n'+commands+'endstream')
  }
  let pdf = '%PDF-1.4\n'
  let entries = '0000000000 65535 f \n'
  for (const [i,object] of objects.entries()) {
    entries += String(pdf.length).padStart(10,'0')+' 00000 n \n'
    pdf += (i+1)+' 0 obj\n'+object+'\nendobj\n'
  }
  const count = objects.length+1, offset = pdf.length
  pdf += 'xref\n0 '+count+'\n'+entries+'trailer\n<< /Size '+count+' /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF\n'
  return Buffer.from(pdf,'ascii')
}
