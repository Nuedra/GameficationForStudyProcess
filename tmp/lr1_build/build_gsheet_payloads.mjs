import fs from "node:fs/promises";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const INPUT = "/Users/igor/NIR/outputs/lr1_google_sheets/electronic_gradebook_2026.xlsx";
const OUTPUT_DIR = "/Users/igor/NIR/tmp/lr1_build/gsheet_payloads";
const ROW_FIRST = 5; // zero-based row 6
const ROW_LAST_EXCLUSIVE = 205;

const sheets = [
  { name: "Итоговая", id: 2000, rows: 205, cols: 20, end: "T205", freezeCols: 3 },
  { name: "Сводная", id: 2001, rows: 205, cols: 19, end: "S205", freezeCols: 3 },
  { name: "Настройки", id: 2002, rows: 60, cols: 14, end: "N49", freezeCols: 0 },
  { name: "Перенос", id: 2003, rows: 205, cols: 37, end: "AK205", freezeCols: 3 },
  { name: "Посещаемость", id: 2004, rows: 205, cols: 41, end: "AO205", freezeCols: 3 },
  { name: "ЛР-1", id: 2005, rows: 205, cols: 13, end: "M205", freezeCols: 3 },
  { name: "ЛР-2", id: 2006, rows: 205, cols: 13, end: "M205", freezeCols: 3 },
  { name: "ЛР-3", id: 2007, rows: 205, cols: 13, end: "M205", freezeCols: 3 },
  { name: "Студенты", id: 2008, rows: 205, cols: 3, end: "C205", freezeCols: 2 },
];

const workbook = await SpreadsheetFile.importXlsx(await FileBlob.load(INPUT));
await fs.rm(OUTPUT_DIR, { recursive: true, force: true });
await fs.mkdir(OUTPUT_DIR, { recursive: true });

const rgb = (hex) => {
  const value = hex.replace("#", "");
  return {
    red: parseInt(value.slice(0, 2), 16) / 255,
    green: parseInt(value.slice(2, 4), 16) / 255,
    blue: parseInt(value.slice(4, 6), 16) / 255,
  };
};

const navy = rgb("#1F4E78");
const white = rgb("#FFFFFF");
const text = rgb("#1F2937");
const muted = rgb("#667085");
const input = rgb("#FFF2CC");
const calc = rgb("#D9EAF7");
const green = rgb("#E2F0D9");
const red = rgb("#F4CCCC");
const cyan = rgb("#DDEBF7");

const setupRequests = [
  { updateSpreadsheetProperties: { properties: { locale: "en_US", timeZone: "Europe/Moscow" }, fields: "locale,timeZone" } },
  { addSheet: { properties: { sheetId: 2999, title: "__tmp__", index: 0, gridProperties: { rowCount: 1, columnCount: 1 } } } },
];

for (const oldId of [0, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008]) setupRequests.push({ deleteSheet: { sheetId: oldId } });
const tabColors = ["#1F4E78", "#4472C4", "#70AD47", "#A5A5A5", "#5B9BD5", "#9DC3E6", "#9DC3E6", "#9DC3E6", "#A5A5A5"];
for (let i = 0; i < sheets.length; i++) {
  const sheet = sheets[i];
  setupRequests.push({
    addSheet: {
      properties: {
        sheetId: sheet.id,
        title: sheet.name,
        index: i,
        gridProperties: { rowCount: sheet.rows, columnCount: sheet.cols, frozenRowCount: sheet.name === "Настройки" ? 0 : 5, frozenColumnCount: sheet.freezeCols, hideGridlines: true },
        tabColorStyle: { rgbColor: rgb(tabColors[i]) },
      },
    },
  });
}
setupRequests.push({ deleteSheet: { sheetId: 2999 } });
await fs.writeFile(`${OUTPUT_DIR}/00_reset.json`, JSON.stringify(setupRequests));

function colLetters(index) {
  let n = index + 1;
  let result = "";
  while (n > 0) {
    n--;
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26);
  }
  return result;
}

function serializeCell(value, formula) {
  if (formula) return String(formula).replace(/[\t\r\n]+/g, " ");
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return String((value.getTime() / 86400000) + 25569);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  return String(value).replace(/[\t\r\n]+/g, " ");
}

for (const sheetDef of sheets) {
  const ws = workbook.worksheets.getItem(sheetDef.name);
  const chunkSize = sheetDef.name === "Перенос" ? 50 : 100;
  for (let start = 1; start <= sheetDef.rows; start += chunkSize) {
    const end = Math.min(sheetDef.rows, start + chunkSize - 1);
    const range = ws.getRange(`A${start}:${colLetters(sheetDef.cols - 1)}${end}`);
    const values = range.values;
    const formulas = range.formulas;
    const lines = values.map((row, r) => row.map((value, c) => serializeCell(value, formulas?.[r]?.[c])).join("\t"));
    const request = {
      pasteData: {
        coordinate: { sheetId: sheetDef.id, rowIndex: start - 1, columnIndex: 0 },
        data: lines.join("\n"),
        type: "PASTE_NORMAL",
        delimiter: "\t",
      },
    };
    const safe = sheetDef.name.replace(/[^0-9A-Za-zА-Яа-я-]/g, "_");
    await fs.writeFile(`${OUTPUT_DIR}/10_paste_${safe}_${String(start).padStart(3, "0")}.json`, JSON.stringify([request]));
  }
}

const gridRange = (sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex) => ({ sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex });
const repeat = (range, userEnteredFormat, fields) => ({ repeatCell: { range, cell: { userEnteredFormat }, fields: `userEnteredFormat(${fields})` } });
const formatRequests = [];

for (const sheet of sheets) {
  formatRequests.push(repeat(gridRange(sheet.id, 0, sheet.rows, 0, sheet.cols), {
    textFormat: { fontFamily: "Arial", fontSize: 10, foregroundColorStyle: { rgbColor: text } },
    verticalAlignment: "MIDDLE",
  }, "textFormat,verticalAlignment"));
  formatRequests.push(repeat(gridRange(sheet.id, 1, 2, 0, 1), {
    textFormat: { fontFamily: "Arial", fontSize: 14, bold: true, foregroundColorStyle: { rgbColor: navy } },
  }, "textFormat"));
  formatRequests.push(repeat(gridRange(sheet.id, 2, 3, 0, Math.min(sheet.cols, 14)), {
    textFormat: { fontFamily: "Arial", fontSize: 10, italic: true, foregroundColorStyle: { rgbColor: muted } },
  }, "textFormat"));
  if (sheet.name !== "Настройки") {
    formatRequests.push(repeat(gridRange(sheet.id, 4, 5, 0, sheet.cols), {
      backgroundColorStyle: { rgbColor: navy },
      textFormat: { fontFamily: "Arial", fontSize: 10, bold: true, foregroundColorStyle: { rgbColor: white } },
      horizontalAlignment: "CENTER",
      verticalAlignment: "MIDDLE",
      wrapStrategy: "WRAP",
    }, "backgroundColorStyle,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy"));
    formatRequests.push({ updateDimensionProperties: { range: { sheetId: sheet.id, dimension: "ROWS", startIndex: 4, endIndex: 5 }, properties: { pixelSize: 42 }, fields: "pixelSize" } });
    formatRequests.push({ setBasicFilter: { filter: { range: gridRange(sheet.id, 4, sheet.rows, 0, sheet.cols) } } });
  }
}

// Настройки: заголовки, ввод и даты.
for (const range of [gridRange(2002, 4, 5, 0, 3), gridRange(2002, 23, 24, 0, 14), gridRange(2002, 29, 30, 0, 3)]) {
  formatRequests.push(repeat(range, {
    backgroundColorStyle: { rgbColor: navy },
    textFormat: { fontFamily: "Arial", fontSize: 10, bold: true, foregroundColorStyle: { rgbColor: white } },
    horizontalAlignment: "CENTER",
    verticalAlignment: "MIDDLE",
    wrapStrategy: "WRAP",
  }, "backgroundColorStyle,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy"));
}
for (const range of [gridRange(2002, 5, 22, 1, 2), gridRange(2002, 24, 27, 1, 14)]) {
  formatRequests.push(repeat(range, { backgroundColorStyle: { rgbColor: input } }, "backgroundColorStyle"));
}
for (const range of [gridRange(2002, 5, 7, 1, 2), gridRange(2002, 24, 27, 1, 2), gridRange(2002, 30, 46, 1, 3)]) {
  formatRequests.push(repeat(range, { numberFormat: { type: "DATE", pattern: "dd.mm.yyyy" } }, "numberFormat"));
}
formatRequests.push(repeat(gridRange(2002, 8, 9, 1, 2), { numberFormat: { type: "PERCENT", pattern: "0.0%" } }, "numberFormat"));
formatRequests.push(repeat(gridRange(2002, 14, 15, 1, 2), { numberFormat: { type: "PERCENT", pattern: "0.0%" } }, "numberFormat"));
formatRequests.push(repeat(gridRange(2002, 21, 22, 1, 2), { numberFormat: { type: "PERCENT", pattern: "0.0%" } }, "numberFormat"));

// Рабочие листы: различение ввода и расчётов.
formatRequests.push(repeat(gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 35), { horizontalAlignment: "CENTER" }, "horizontalAlignment"));
formatRequests.push(repeat(gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 35, 41), { backgroundColorStyle: { rgbColor: calc } }, "backgroundColorStyle"));
formatRequests.push(repeat(gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 37, 38), { numberFormat: { type: "PERCENT", pattern: "0.0%" } }, "numberFormat"));
formatRequests.push({ updateDimensionProperties: { range: { sheetId: 2004, dimension: "ROWS", startIndex: ROW_FIRST, endIndex: ROW_LAST_EXCLUSIVE }, properties: { pixelSize: 28 }, fields: "pixelSize" } });
formatRequests.push({ updateDimensionProperties: { range: { sheetId: 2004, dimension: "ROWS", startIndex: 4, endIndex: 5 }, properties: { pixelSize: 58 }, fields: "pixelSize" } });
for (const sheetId of [2005, 2006, 2007]) {
  formatRequests.push(repeat(gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 7), { backgroundColorStyle: { rgbColor: input } }, "backgroundColorStyle"));
  formatRequests.push(repeat(gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, 7, 13), { backgroundColorStyle: { rgbColor: calc } }, "backgroundColorStyle"));
  formatRequests.push(repeat(gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 4), { numberFormat: { type: "DATE", pattern: "dd.mm.yyyy" } }, "numberFormat"));
  formatRequests.push(repeat(gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, 9, 10), { numberFormat: { type: "PERCENT", pattern: "0.0%" } }, "numberFormat"));
  formatRequests.push(repeat(gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, 10, 11), { numberFormat: { type: "NUMBER", pattern: "0.00" } }, "numberFormat"));
}
formatRequests.push(repeat(gridRange(2003, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 21), { backgroundColorStyle: { rgbColor: calc }, numberFormat: { type: "NUMBER", pattern: "0.00" } }, "backgroundColorStyle,numberFormat"));
formatRequests.push(repeat(gridRange(2003, ROW_FIRST, ROW_LAST_EXCLUSIVE, 21, 37), { backgroundColorStyle: { rgbColor: rgb("#F2F2F2") } }, "backgroundColorStyle"));
formatRequests.push(repeat(gridRange(2001, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 19), { backgroundColorStyle: { rgbColor: calc } }, "backgroundColorStyle"));
for (const col of [3, 6, 9]) formatRequests.push(repeat(gridRange(2001, ROW_FIRST, ROW_LAST_EXCLUSIVE, col, col + 1), { numberFormat: { type: "DATE", pattern: "dd.mm.yyyy" } }, "numberFormat"));
formatRequests.push(repeat(gridRange(2001, ROW_FIRST, ROW_LAST_EXCLUSIVE, 14, 15), { numberFormat: { type: "PERCENT", pattern: "0.0%" } }, "numberFormat"));
formatRequests.push(repeat(gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 14), { backgroundColorStyle: { rgbColor: calc }, numberFormat: { type: "NUMBER", pattern: "0.00" } }, "backgroundColorStyle,numberFormat"));
formatRequests.push(repeat(gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 10, 11), { numberFormat: { type: "PERCENT", pattern: "0.0%" } }, "numberFormat"));
formatRequests.push(repeat(gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 14, 15), { backgroundColorStyle: { rgbColor: input } }, "backgroundColorStyle"));
formatRequests.push(repeat(gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 15, 20), { backgroundColorStyle: { rgbColor: calc } }, "backgroundColorStyle"));

// Ширины столбцов.
const widthGroups = [
  [2000, [[0, 1, 65], [1, 2, 250], [2, 3, 90], [3, 20, 92]]],
  [2001, [[0, 1, 65], [1, 2, 250], [2, 3, 90], [3, 19, 96]]],
  [2002, [[0, 1, 270], [1, 2, 125], [2, 3, 360], [3, 14, 95]]],
  [2003, [[0, 1, 65], [1, 2, 250], [2, 3, 90], [3, 37, 92]]],
  [2004, [[0, 1, 65], [1, 2, 250], [2, 3, 90], [3, 35, 28], [35, 41, 95]]],
  [2005, [[0, 1, 65], [1, 2, 250], [2, 3, 90], [3, 13, 100]]],
  [2006, [[0, 1, 65], [1, 2, 250], [2, 3, 90], [3, 13, 100]]],
  [2007, [[0, 1, 65], [1, 2, 250], [2, 3, 90], [3, 13, 100]]],
  [2008, [[0, 1, 65], [1, 2, 285], [2, 3, 95]]],
];
for (const [sheetId, groups] of widthGroups) {
  for (const [startIndex, endIndex, pixelSize] of groups) {
    formatRequests.push({ updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex, endIndex }, properties: { pixelSize }, fields: "pixelSize" } });
  }
}

// Проверка данных.
formatRequests.push({ setDataValidation: { range: gridRange(2002, 13, 14, 1, 2), rule: { condition: { type: "ONE_OF_LIST", values: [{ userEnteredValue: "Пропорционально" }, { userEnteredValue: "Равномерно" }] }, strict: true, showCustomUi: true } } });
formatRequests.push({ setDataValidation: { range: gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 35), rule: { condition: { type: "ONE_OF_LIST", values: [{ userEnteredValue: "П" }, { userEnteredValue: "Н" }] }, strict: true, showCustomUi: true } } });
const labMaxima = [[15, 15, 10], [12, 16, 12], [10, 15, 15]];
for (let lab = 0; lab < 3; lab++) {
  const sheetId = 2005 + lab;
  const cols = [4, 5, 6];
  cols.forEach((col, idx) => {
    const max = labMaxima[lab][idx];
    const letter = colLetters(col);
    formatRequests.push({ setDataValidation: { range: gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, col, col + 1), rule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: `=OR(${letter}6="",AND(ISNUMBER(${letter}6),${letter}6=INT(${letter}6),${letter}6>=0,${letter}6<=${max}))` }] }, strict: true, inputMessage: `Введите целое число от 0 до ${max}` } } });
  });
}
formatRequests.push({ setDataValidation: { range: gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 14, 15), rule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: '=OR(O6="",AND(ISNUMBER(O6),O6=INT(O6),O6>=0,O6<=15))' }] }, strict: true, inputMessage: "Введите целое число от 0 до 15" } } });

// Условное форматирование итоговых зон и статусов.
const addBoolean = (sheetId, range, formula, backgroundColor, foregroundColor = text, bold = false) => ({
  addConditionalFormatRule: {
    rule: { ranges: [range], booleanRule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: formula }] }, format: { backgroundColorStyle: { rgbColor: backgroundColor }, textFormat: { bold, foregroundColorStyle: { rgbColor: foregroundColor } } } } },
    index: 0,
  },
});
formatRequests.push(addBoolean(2000, gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 16, 17), '=AND(Q6<>"",Q6<60)', red, rgb("#9C0006"), true));
formatRequests.push(addBoolean(2000, gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 16, 17), '=AND(Q6>=60,Q6<70)', input, rgb("#7F6000"), true));
formatRequests.push(addBoolean(2000, gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 16, 17), '=AND(Q6>=70,Q6<90)', cyan, navy, true));
formatRequests.push(addBoolean(2000, gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 16, 17), '=Q6>=90', green, rgb("#1B5E20"), true));
formatRequests.push(addBoolean(2000, gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 16, 17), '=Q6=""', calc, text, false));
formatRequests.push(addBoolean(2004, gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 35), '=D6="П"', rgb("#70AD47"), rgb("#70AD47"), true));
formatRequests.push(addBoolean(2004, gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 3, 35), '=D6="Н"', rgb("#E74C3C"), rgb("#E74C3C"), true));
formatRequests.push(addBoolean(2004, gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 37, 38), '=AL6<0.6', red, rgb("#9C0006"), true));
formatRequests.push(addBoolean(2004, gridRange(2004, ROW_FIRST, ROW_LAST_EXCLUSIVE, 37, 38), '=AL6>=0.6', green, rgb("#1B5E20"), false));
for (const [sheetId, startCol, endCol, firstLetter] of [[2000, 4, 16, "E"], [2001, 5, 12, "F"], [2003, 18, 21, "S"], [2005, 11, 13, "L"], [2006, 11, 13, "L"], [2007, 11, 13, "L"]]) {
  formatRequests.push(addBoolean(sheetId, gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, startCol, endCol), `=${firstLetter}6="а"`, green, rgb("#1B5E20"), true));
  formatRequests.push(addBoolean(sheetId, gridRange(sheetId, ROW_FIRST, ROW_LAST_EXCLUSIVE, startCol, endCol), `=${firstLetter}6="н/а"`, red, rgb("#9C0006"), true));
}
formatRequests.push(addBoolean(2000, gridRange(2000, ROW_FIRST, ROW_LAST_EXCLUSIVE, 19, 20), '=T6="да"', green, rgb("#1B5E20"), true));
formatRequests.push(addBoolean(2001, gridRange(2001, ROW_FIRST, ROW_LAST_EXCLUSIVE, 18, 19), '=S6="да"', green, rgb("#1B5E20"), true));

await fs.writeFile(`${OUTPUT_DIR}/20_format.json`, JSON.stringify(formatRequests));
await fs.writeFile(`${OUTPUT_DIR}/30_finalize.json`, JSON.stringify([
  { updateSpreadsheetProperties: { properties: { locale: "ru_RU", timeZone: "Europe/Moscow" }, fields: "locale,timeZone" } },
]));

const files = (await fs.readdir(OUTPUT_DIR)).sort();
console.log(JSON.stringify({ outputDir: OUTPUT_DIR, files }));
