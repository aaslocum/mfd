/**
 * Convert an array of objects to CSV and trigger download.
 * @param {Object[]} data - Array of row objects
 * @param {string} filename - Download filename (e.g. "segment-economics.csv")
 * @param {string[]} [columns] - Optional ordered column list. If omitted, uses keys from first row.
 */
export function exportToCSV(data, filename, columns) {
  if (!data || data.length === 0) return;

  const cols = columns || Object.keys(data[0]);

  const escapeCell = (val) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  };

  const header = cols.map(escapeCell).join(',');
  const rows = data.map(row =>
    cols.map(col => escapeCell(row[col])).join(',')
  );

  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();

  URL.revokeObjectURL(url);
}
