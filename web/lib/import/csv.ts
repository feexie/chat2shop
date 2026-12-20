// CSV text to rows. Handles what Excel and Google Sheets export: quoted cells
// with commas, doubled quotes and line breaks inside, Windows line endings,
// and semicolons or tabs instead of commas.
// Format: https://www.rfc-editor.org/rfc/rfc4180

/** File bytes to text: UTF-8, UTF-16 with a mark, or the Windows encoding that older Excel versions use. */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes); // also drops a byte order mark
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The separator used most in the first line that has text, ignoring quoted parts. */
function separatorOf(text: string): string {
  const line = text.replace(/"[^"]*"/g, "").split(/\r\n|\n|\r/).find((l) => l.trim() !== "") ?? "";
  const count = (separator: string) => line.split(separator).length;
  return [",", ";", "\t"].reduce((best, next) => (count(next) > count(best) ? next : best));
}

/** Every line becomes a row, blank ones too, so row numbers match the spreadsheet. */
export function parseCsv(text: string): string[][] {
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false; // inside quote marks now
  let wasQuoted = false; // this cell had quote marks

  const endCell = () => {
    row.push(cell);
    cell = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && !wasQuoted && cell.trim() === "") {
      cell = "";
      quoted = wasQuoted = true;
    } else if (char === separator) {
      endCell();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      cell += char; // a quote in the middle of a cell, such as 15" wheels, is text
    }
  }
  if (cell !== "" || wasQuoted || row.length > 0) endRow();
  return rows;
}
