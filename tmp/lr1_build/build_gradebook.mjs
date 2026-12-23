import fs from "node:fs/promises";
import { FileBlob, SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const OUTPUT_DIR = "/Users/igor/NIR/outputs/lr1_google_sheets";
const PREVIEW_DIR = "/Users/igor/NIR/tmp/lr1_build/previews";
const OUTPUT_PATH = `${OUTPUT_DIR}/electronic_gradebook_2026.xlsx`;
const FONT = "Arial";
const ROW_FIRST = 6;
const ROW_LAST = 205;
const STUDENT_COUNT = 200;

const COLORS = {
  navy: "#1F4E78",
  blue: "#D9EAF7",
  input: "#FFF2CC",
  green: "#E2F0D9",
  red: "#F4CCCC",
  yellow: "#FFF2CC",
  cyan: "#DDEBF7",
  gray: "#E7E6E6",
  border: "#B7C9D6",
  text: "#1F2937",
  muted: "#667085",
  white: "#FFFFFF",
};

const labConfigs = [
  {
    code: "ЛР-1",
    deadline: new Date(Date.UTC(2026, 9, 1)),
    criteria: [
      { name: "Структура данных", max: 15, min: 6 },
      { name: "Формулы", max: 15, min: 6 },
      { name: "Оформление", max: 10, min: 3 },
    ],
  },
  {
    code: "ЛР-2",
    deadline: new Date(Date.UTC(2026, 10, 5)),
    criteria: [
      { name: "Нормализация", max: 12, min: 5 },
      { name: "Поиск и связи", max: 16, min: 7 },
      { name: "Корректность", max: 12, min: 5 },
    ],
  },
  {
    code: "ЛР-3",
    deadline: new Date(Date.UTC(2026, 11, 17)),
    criteria: [
      { name: "Аналитика", max: 10, min: 4 },
      { name: "Перенос баллов", max: 15, min: 6 },
      { name: "Защита работы", max: 15, min: 6 },
    ],
  },
];

function addDays(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

function mulberry32(seed) {
  return function random() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(20260901);
const randInt = (min, max) => Math.floor(random() * (max - min + 1)) + min;

const maleSurnames = [
  "Иванов", "Петров", "Сидоров", "Смирнов", "Кузнецов", "Попов", "Васильев", "Соколов", "Михайлов", "Новиков",
  "Фёдоров", "Морозов", "Волков", "Алексеев", "Лебедев", "Семёнов", "Егоров", "Павлов", "Козлов", "Степанов",
];
const femaleSurnames = maleSurnames.map((name) => `${name}а`);
const maleNames = ["Александр", "Максим", "Иван", "Дмитрий", "Артём", "Михаил", "Никита", "Илья", "Кирилл", "Андрей"];
const femaleNames = ["Анна", "Мария", "Екатерина", "Алина", "София", "Дарья", "Виктория", "Полина", "Елена", "Ксения"];
const malePatronymics = ["Александрович", "Сергеевич", "Иванович", "Дмитриевич", "Андреевич", "Михайлович", "Олегович", "Павлович", "Романович", "Викторович"];
const femalePatronymics = ["Александровна", "Сергеевна", "Ивановна", "Дмитриевна", "Андреевна", "Михайловна", "Олеговна", "Павловна", "Романовна", "Викторовна"];

const groupOrder = ["Б23-504", "Б23-514", "Б23-524", "Б23-534", "Б23-544", "Б23-554"];
const students = Array.from({ length: STUDENT_COUNT }, (_, i) => {
  const female = i >= 100;
  const j = female ? i - 100 : i;
  const surnames = female ? femaleSurnames : maleSurnames;
  const names = female ? femaleNames : maleNames;
  const patronymics = female ? femalePatronymics : malePatronymics;
  return {
    originalNo: i + 1,
    fio: `${surnames[j % surnames.length]} ${names[Math.floor(j / 20) % names.length]} ${patronymics[Math.floor(j / 10) % patronymics.length]}`,
    group: groupOrder[i % groupOrder.length],
  };
})
  .sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) || a.originalNo - b.originalNo)
  .map((student, index) => ({ ...student, no: index + 1 }));

const weekSchedule = Array.from({ length: 16 }, (_, week) => ({
  week: week + 1,
  lecture: addDays(new Date(Date.UTC(2026, 8, 1)), week * 7),
  lab: addDays(new Date(Date.UTC(2026, 8, 3)), week * 7),
}));

function formatDateHeader(date) {
  return new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(date);
}

function styleBase(sheet, rangeAddress) {
  const range = sheet.getRange(rangeAddress);
  range.format.font = { name: FONT, size: 10, color: COLORS.text };
  range.format.verticalAlignment = "center";
}

function styleTitle(sheet, title, note) {
  sheet.getRange("A2").values = [[title]];
  sheet.getRange("A2").format.font = { name: FONT, size: 14, bold: true, color: COLORS.navy };
  sheet.getRange("A3").values = [[note]];
  sheet.getRange("A3").format.font = { name: FONT, size: 10, italic: true, color: COLORS.muted };
}

function styleHeader(sheet, address) {
  const range = sheet.getRange(address);
  range.format.fill = COLORS.navy;
  range.format.font = { name: FONT, size: 10, bold: true, color: COLORS.white };
  range.format.horizontalAlignment = "center";
  range.format.verticalAlignment = "center";
  range.format.wrapText = true;
  range.format.borders = { preset: "all", style: "thin", color: COLORS.white };
}

function styleTableBody(sheet, address) {
  const range = sheet.getRange(address);
  range.format.borders = {
    insideHorizontal: { style: "thin", color: "#D8E2E8" },
    bottom: { style: "thin", color: COLORS.border },
  };
}

function styleInput(sheet, address) {
  sheet.getRange(address).format.fill = COLORS.input;
}

function addStatusRules(range) {
  range.conditionalFormats.add("cellIs", { operator: "equal", formula: '"а"', format: { fill: COLORS.green, font: { bold: true, color: "#2E7D32" } } });
  range.conditionalFormats.add("cellIs", { operator: "equal", formula: '"н/а"', format: { fill: COLORS.red, font: { bold: true, color: "#9C0006" } } });
}

function addScoreValidation(sheet, column, max) {
  sheet.dataValidations.add({ range: `${column}${ROW_FIRST}:${column}${ROW_LAST}`, rule: { type: "whole", operator: "between", formula1: 0, formula2: max } });
  const range = sheet.getRange(`${column}${ROW_FIRST}:${column}${ROW_LAST}`);
  range.conditionalFormats.addCustom(
    `=AND(${column}${ROW_FIRST}<>"",OR(NOT(ISNUMBER(${column}${ROW_FIRST})),${column}${ROW_FIRST}<0,${column}${ROW_FIRST}>${max},MOD(${column}${ROW_FIRST},1)<>0))`,
    { fill: COLORS.red, font: { bold: true, color: "#9C0006" } },
  );
  range.conditionalFormats.add("cellIs", { operator: "equal", formula: max, format: { fill: COLORS.green, font: { bold: true, color: "#1B5E20" } } });
}

function setColumnWidths(sheet, widths) {
  for (const [column, pixels] of Object.entries(widths)) {
    sheet.getRange(`${column}:${column}`).format.columnWidthPx = pixels;
  }
}

function addTable(sheet, address, name, style = "TableStyleMedium2") {
  const table = sheet.tables.add(address, true, name);
  table.style = style;
  table.showFilterButton = true;
  table.showBandedColumns = false;
  return table;
}

function lookupFormula(targetSheet, targetColumn, row = ROW_FIRST) {
  return `=INDEX('${targetSheet}'!$${targetColumn}$${ROW_FIRST}:$${targetColumn}$${ROW_LAST},MATCH($B${row},'${targetSheet}'!$B$${ROW_FIRST}:$B$${ROW_LAST},0))`;
}

function lookupExpr(targetSheet, targetColumn, row = ROW_FIRST) {
  return lookupFormula(targetSheet, targetColumn, row).slice(1);
}

function populateStudentIdentity(sheet) {
  sheet.getRange(`A${ROW_FIRST}:A${ROW_LAST}`).values = students.map((student) => [student.no]);
  sheet.getRange(`B${ROW_FIRST}`).formulas = [[`=IFERROR(INDEX('Студенты'!$B$${ROW_FIRST}:$B$${ROW_LAST},MATCH($A${ROW_FIRST},'Студенты'!$A$${ROW_FIRST}:$A$${ROW_LAST},0)),"")`]];
  sheet.getRange(`B${ROW_FIRST}:B${ROW_LAST}`).fillDown();
  sheet.getRange(`C${ROW_FIRST}`).formulas = [[`=IFERROR(INDEX('Студенты'!$C$${ROW_FIRST}:$C$${ROW_LAST},MATCH($A${ROW_FIRST},'Студенты'!$A$${ROW_FIRST}:$A$${ROW_LAST},0)),"")`]];
  sheet.getRange(`C${ROW_FIRST}:C${ROW_LAST}`).fillDown();
}

await fs.mkdir(OUTPUT_DIR, { recursive: true });
await fs.mkdir(PREVIEW_DIR, { recursive: true });

const workbook = Workbook.create();
const finalSheet = workbook.worksheets.add("Итоговая");
const summarySheet = workbook.worksheets.add("Сводная");
const settingsSheet = workbook.worksheets.add("Настройки");
const transferSheet = workbook.worksheets.add("Перенос");
const attendanceSheet = workbook.worksheets.add("Посещаемость");
const labSheets = labConfigs.map((config) => workbook.worksheets.add(config.code));
const studentsSheet = workbook.worksheets.add("Студенты");

for (const sheet of [finalSheet, summarySheet, settingsSheet, transferSheet, attendanceSheet, ...labSheets, studentsSheet]) {
  sheet.showGridLines = false;
}
finalSheet.tabColor = COLORS.navy;
summarySheet.tabColor = "#4472C4";
settingsSheet.tabColor = "#70AD47";
transferSheet.tabColor = "#A5A5A5";
attendanceSheet.tabColor = "#5B9BD5";
labSheets.forEach((sheet) => (sheet.tabColor = "#9DC3E6"));

// Настройки
styleTitle(settingsSheet, "Настройки электронной ведомости", "Все жёлтые значения можно менять. Формулы на остальных листах используют эти параметры.");
settingsSheet.getRange("A5:C5").values = [["Параметр", "Значение", "Комментарий"]];
const generalSettings = [
  ["Начало семестра", new Date(Date.UTC(2026, 8, 1)), "Первая лекция"],
  ["Конец семестра", new Date(Date.UTC(2026, 11, 31)), "Последний допустимый день сдачи"],
  ["Количество недель", 16, "По одной лекции и одной лабораторной в неделю"],
  ["Порог посещаемости", 0.6, "Ниже порога начисляется отрицательная корректировка"],
  ["Максимум баллов за посещаемость", 10, "Баллы начисляются только при посещаемости не ниже 60%"],
  ["Максимальный штраф за посещаемость", 10, "Штраф растёт линейно от порога до 0%"],
  ["Максимум за экзамен/зачёт", 15, "Вводится вручную в итоговой ведомости"],
  ["Порог автомата", 80, "Из 85 семестровых баллов"],
  ["Способ переноса", "Пропорционально", "Можно выбрать равномерное распределение"],
  ["Штраф за неделю просрочки", 0.05, "Каждая начатая неделя уменьшает балл на 5%"],
  ["Целевой максимум раздела", 25, "После переноса каждый раздел ограничен 25 баллами"],
  ["Порог аттестации раздела", 15, "До переноса и после него"],
  ["Максимальный итоговый балл", 100, "75 за разделы + 10 посещаемость + 15 экзамен"],
  ["Нижняя граница оценки 3", 60, "Красная зона ниже 60"],
  ["Нижняя граница оценки 4", 70, "Голубая зона 70–89,99"],
  ["Нижняя граница оценки 5", 90, "Зелёная зона от 90"],
  ["Минимальный порог сдачи ЛР", 0.6, "Не менее 60% от максимума лабораторной"],
];
settingsSheet.getRange("A6:C22").values = generalSettings;
settingsSheet.getRange("A24:N24").values = [[
  "Работа", "Дедлайн", "Критерий 1", "Макс. 1", "Мин. 1", "Критерий 2", "Макс. 2", "Мин. 2", "Критерий 3", "Макс. 3", "Мин. 3", "Макс. ЛР", "Макс. раздела", "Порог раздела",
]];
settingsSheet.getRange("A25:N27").values = labConfigs.map((lab) => [
  lab.code,
  lab.deadline,
  lab.criteria[0].name,
  lab.criteria[0].max,
  lab.criteria[0].min,
  lab.criteria[1].name,
  lab.criteria[1].max,
  lab.criteria[1].min,
  lab.criteria[2].name,
  lab.criteria[2].max,
  lab.criteria[2].min,
  lab.criteria.reduce((sum, criterion) => sum + criterion.max, 0),
  25,
  15,
]);
settingsSheet.getRange("A30:C30").values = [["Учебная неделя", "Лекция", "Лабораторная"]];
settingsSheet.getRange("A31:C46").values = weekSchedule.map((item) => [item.week, item.lecture, item.lab]);
settingsSheet.getRange("A49").values = [["Основание: задание «Лабораторная работа №1 — Электронная ведомость». Реализация включает все основные и дополнительные требования."]];
styleBase(settingsSheet, "A2:N49");
styleHeader(settingsSheet, "A5:C5");
styleHeader(settingsSheet, "A24:N24");
styleHeader(settingsSheet, "A30:C30");
styleInput(settingsSheet, "B6:B22");
styleInput(settingsSheet, "B25:N27");
settingsSheet.getRange("B6:B7").format.numberFormat = "dd/mm/yyyy";
settingsSheet.getRange("B25:B27").format.numberFormat = "dd/mm/yyyy";
settingsSheet.getRange("B9").setNumberFormat("0.0%");
settingsSheet.getRange("B15").setNumberFormat("0.0%");
settingsSheet.getRange("B22").setNumberFormat("0.0%");
settingsSheet.getRange("B31:C46").format.numberFormat = "dd/mm/yyyy";
settingsSheet.dataValidations.add({ range: "B14", rule: { type: "list", values: ["Пропорционально", "Равномерно"] } });
settingsSheet.getRange("A49:N49").format.font = { name: FONT, size: 9, italic: true, color: COLORS.muted };
styleTableBody(settingsSheet, "A6:C22");
styleTableBody(settingsSheet, "A25:N27");
styleTableBody(settingsSheet, "A31:C46");
setColumnWidths(settingsSheet, { A: 270, B: 125, C: 360, D: 80, E: 80, F: 145, G: 80, H: 80, I: 145, J: 80, K: 80, L: 90, M: 105, N: 105 });

// Студенты
styleTitle(studentsSheet, "Список студентов", "Единственный источник ФИО и групп для всех листов. Студенты расположены по группам.");
studentsSheet.getRange("A5:C5").values = [["№ п/п", "ФИО", "Группа"]];
studentsSheet.getRange(`A${ROW_FIRST}:C${ROW_LAST}`).values = students.map((student) => [student.no, student.fio, student.group]);
styleBase(studentsSheet, "A2:C205");
styleHeader(studentsSheet, "A5:C5");
styleTableBody(studentsSheet, `A${ROW_FIRST}:C${ROW_LAST}`);
addTable(studentsSheet, `A5:C${ROW_LAST}`, "StudentsTable", "TableStyleMedium2");
studentsSheet.freezePanes.freezeRows(5);
studentsSheet.freezePanes.freezeColumns(2);
setColumnWidths(studentsSheet, { A: 70, B: 285, C: 95 });

// Посещаемость
styleTitle(attendanceSheet, "Посещаемость за осенний семестр 2026", "16 недель: зелёный квадрат — присутствовал, красный — отсутствовал. Значение меняется через список П/Н.");
const attendanceHeaders = ["№ п/п", "ФИО", "Группа"];
for (const item of weekSchedule) {
  attendanceHeaders.push(`Н${item.week} Лек\n${formatDateHeader(item.lecture)}`);
  attendanceHeaders.push(`Н${item.week} ЛР\n${formatDateHeader(item.lab)}`);
}
attendanceHeaders.push("Посещено", "Всего занятий", "Посещаемость", "Баллы (+)", "Штраф (-)", "Статус");
attendanceSheet.getRange("A5:AO5").values = [attendanceHeaders];
const attendanceRows = students.map((student, i) => {
  const absentCount = i === 0 ? 32 : i % 10 === 0 ? 15 + (i % 4) : 2 + randInt(0, 8);
  const indices = Array.from({ length: 32 }, (_, index) => index);
  for (let k = indices.length - 1; k > 0; k--) {
    const j = randInt(0, k);
    [indices[k], indices[j]] = [indices[j], indices[k]];
  }
  const absent = new Set(indices.slice(0, absentCount));
  const marks = Array.from({ length: 32 }, (_, index) => (absent.has(index) ? "Н" : "П"));
  return [student.no, null, null, ...marks];
});
attendanceSheet.getRange(`A${ROW_FIRST}:AI${ROW_LAST}`).values = attendanceRows;
populateStudentIdentity(attendanceSheet);
attendanceSheet.getRange(`AJ${ROW_FIRST}`).formulas = [[`=COUNTIF(D${ROW_FIRST}:AI${ROW_FIRST},"П")`]];
attendanceSheet.getRange(`AJ${ROW_FIRST}:AJ${ROW_LAST}`).fillDown();
attendanceSheet.getRange(`AK${ROW_FIRST}`).formulas = [[`=COUNTA($D$5:$AI$5)`]];
attendanceSheet.getRange(`AK${ROW_FIRST}:AK${ROW_LAST}`).fillDown();
attendanceSheet.getRange(`AL${ROW_FIRST}`).formulas = [[`=AJ${ROW_FIRST}/AK${ROW_FIRST}`]];
attendanceSheet.getRange(`AL${ROW_FIRST}:AL${ROW_LAST}`).fillDown();
attendanceSheet.getRange(`AM${ROW_FIRST}`).formulas = [[`=IF(AL${ROW_FIRST}<'Настройки'!$B$9,0,ROUND(AL${ROW_FIRST}*'Настройки'!$B$10,2))`]];
attendanceSheet.getRange(`AM${ROW_FIRST}:AM${ROW_LAST}`).fillDown();
attendanceSheet.getRange(`AN${ROW_FIRST}`).formulas = [[`=IF(AL${ROW_FIRST}<'Настройки'!$B$9,-ROUND(('Настройки'!$B$9-AL${ROW_FIRST})/'Настройки'!$B$9*'Настройки'!$B$11,2),0)`]];
attendanceSheet.getRange(`AN${ROW_FIRST}:AN${ROW_LAST}`).fillDown();
attendanceSheet.getRange(`AO${ROW_FIRST}`).formulas = [[`=IF(AL${ROW_FIRST}>='Настройки'!$B$9,"норма","ниже 60%")`]];
attendanceSheet.getRange(`AO${ROW_FIRST}:AO${ROW_LAST}`).fillDown();
styleBase(attendanceSheet, "A2:AO205");
styleHeader(attendanceSheet, "A5:AO5");
attendanceSheet.getRange(`D${ROW_FIRST}:AI${ROW_LAST}`).format.horizontalAlignment = "center";
attendanceSheet.getRange(`AJ${ROW_FIRST}:AO${ROW_LAST}`).format.fill = COLORS.blue;
attendanceSheet.getRange(`AL${ROW_FIRST}:AL${ROW_LAST}`).setNumberFormat("0.0%");
attendanceSheet.getRange(`AM${ROW_FIRST}:AN${ROW_LAST}`).setNumberFormat("0.00");
attendanceSheet.dataValidations.add({ range: `D${ROW_FIRST}:AI${ROW_LAST}`, rule: { type: "list", values: ["П", "Н"] } });
attendanceSheet.getRange(`D${ROW_FIRST}:AI${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "equal", formula: '"П"', format: { fill: "#70AD47", font: { bold: true, color: "#70AD47" } } });
attendanceSheet.getRange(`D${ROW_FIRST}:AI${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "equal", formula: '"Н"', format: { fill: "#E74C3C", font: { bold: true, color: "#E74C3C" } } });
attendanceSheet.getRange(`AL${ROW_FIRST}:AL${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "lessThan", formula: 0.6, format: { fill: COLORS.red, font: { bold: true, color: "#9C0006" } } });
attendanceSheet.getRange(`AL${ROW_FIRST}:AL${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "greaterThanOrEqual", formula: 0.6, format: { fill: COLORS.green, font: { color: "#1B5E20" } } });
attendanceSheet.getRange(`AO${ROW_FIRST}:AO${ROW_LAST}`).conditionalFormats.add("containsText", { text: "ниже", format: { fill: COLORS.red, font: { bold: true, color: "#9C0006" } } });
addTable(attendanceSheet, `A5:AO${ROW_LAST}`, "AttendanceTable", "TableStyleMedium2");
attendanceSheet.freezePanes.freezeRows(5);
attendanceSheet.freezePanes.freezeColumns(3);
setColumnWidths(attendanceSheet, { A: 65, B: 250, C: 90, AJ: 85, AK: 95, AL: 105, AM: 85, AN: 85, AO: 105 });
attendanceSheet.getRange("D:AI").format.columnWidthPx = 28;
attendanceSheet.getRange("5:5").format.rowHeightPx = 58;
attendanceSheet.getRange(`${ROW_FIRST}:${ROW_LAST}`).format.rowHeightPx = 28;

function generateLabInputRow(student, studentIndex, labIndex) {
  const config = labConfigs[labIndex];
  const failed = studentIndex === 0 || ((studentIndex + labIndex * 3) % 10 === 0);
  let date = addDays(config.deadline, randInt(-18, 12));
  if (labIndex === 2 && date > new Date(Date.UTC(2026, 11, 31))) date = new Date(Date.UTC(2026, 11, 31));
  let scores;
  if (failed) {
    scores = [
      Math.max(0, config.criteria[0].min - randInt(1, Math.max(1, config.criteria[0].min))),
      randInt(0, Math.min(config.criteria[1].max, config.criteria[1].min + 1)),
      randInt(0, Math.min(config.criteria[2].max, config.criteria[2].min + 1)),
    ];
  } else {
    scores = config.criteria.map((criterion) => randInt(Math.max(criterion.min + 2, Math.ceil(criterion.max * 0.62)), criterion.max));
  }
  // Контрольный пример для проверки двух способов переноса: один небольшой
  // излишек ЛР-1 и два дефицита, возникшие только из-за просрочки.
  if (studentIndex === 20) {
    [date, ...scores] = [
      [new Date(Date.UTC(2026, 8, 30)), 8, 9, 9],
      [new Date(Date.UTC(2026, 10, 27)), 5, 7, 5],
      [new Date(Date.UTC(2026, 11, 27)), 4, 6, 6],
    ][labIndex];
  }
  return [student.no, null, null, date, ...scores];
}

// Листы лабораторных работ
labSheets.forEach((sheet, labIndex) => {
  const config = labConfigs[labIndex];
  const settingsRow = 25 + labIndex;
  styleTitle(sheet, `${config.code}: ведомость сдачи`, `Дедлайн: ${formatDateHeader(config.deadline)}.2026. При пересдаче замените дату и баллы в той же строке.`);
  const criterionHeaders = config.criteria.map((criterion) => `${criterion.name}\n0–${criterion.max}`);
  sheet.getRange("A5:M5").values = [[
    "№ п/п", "ФИО", "Группа", "Дата сдачи", ...criterionHeaders,
    "Сумма", "Недель просрочки", "Коэффициент", "Балл после срока", "Критерии", "Аттестация",
  ]];
  sheet.getRange(`A${ROW_FIRST}:G${ROW_LAST}`).values = students.map((student, index) => generateLabInputRow(student, index, labIndex));
  populateStudentIdentity(sheet);
  sheet.getRange(`H${ROW_FIRST}`).formulas = [[`=IF(D${ROW_FIRST}="","",SUM(E${ROW_FIRST}:G${ROW_FIRST}))`]];
  sheet.getRange(`H${ROW_FIRST}:H${ROW_LAST}`).fillDown();
  sheet.getRange(`I${ROW_FIRST}`).formulas = [[`=IF(D${ROW_FIRST}="","",MAX(0,ROUNDUP((D${ROW_FIRST}-'Настройки'!$B$${settingsRow})/7,0)))`]];
  sheet.getRange(`I${ROW_FIRST}:I${ROW_LAST}`).fillDown();
  sheet.getRange(`J${ROW_FIRST}`).formulas = [[`=IF(D${ROW_FIRST}="","",MAX(0,1-I${ROW_FIRST}*'Настройки'!$B$15))`]];
  sheet.getRange(`J${ROW_FIRST}:J${ROW_LAST}`).fillDown();
  sheet.getRange(`K${ROW_FIRST}`).formulas = [[`=IF(D${ROW_FIRST}="","",ROUND(H${ROW_FIRST}*J${ROW_FIRST},2))`]];
  sheet.getRange(`K${ROW_FIRST}:K${ROW_LAST}`).fillDown();
  sheet.getRange(`L${ROW_FIRST}`).formulas = [[`=IF(D${ROW_FIRST}="","н/а",IF(AND(E${ROW_FIRST}>='Настройки'!$E$${settingsRow},F${ROW_FIRST}>='Настройки'!$H$${settingsRow},G${ROW_FIRST}>='Настройки'!$K$${settingsRow}),"а","н/а"))`]];
  sheet.getRange(`L${ROW_FIRST}:L${ROW_LAST}`).fillDown();
  sheet.getRange(`M${ROW_FIRST}`).formulas = [[`=IF(AND(L${ROW_FIRST}="а",K${ROW_FIRST}>='Настройки'!$B$22*'Настройки'!$L$${settingsRow}),"а","н/а")`]];
  sheet.getRange(`M${ROW_FIRST}:M${ROW_LAST}`).fillDown();
  styleBase(sheet, "A2:M205");
  styleHeader(sheet, "A5:M5");
  styleInput(sheet, `D${ROW_FIRST}:G${ROW_LAST}`);
  sheet.getRange(`H${ROW_FIRST}:M${ROW_LAST}`).format.fill = COLORS.blue;
  ["E", "F", "G"].forEach((column, columnIndex) => addScoreValidation(sheet, column, config.criteria[columnIndex].max));
  addStatusRules(sheet.getRange(`L${ROW_FIRST}:M${ROW_LAST}`));
  addTable(sheet, `A5:M${ROW_LAST}`, `Lab${labIndex + 1}Table`, "TableStyleMedium2");
  sheet.getRange(`D${ROW_FIRST}:D${ROW_LAST}`).format.numberFormat = "dd/mm/yyyy";
  sheet.getRange(`J${ROW_FIRST}:J${ROW_LAST}`).format.numberFormat = "0.0%";
  sheet.getRange(`K${ROW_FIRST}:K${ROW_LAST}`).format.numberFormat = "0.00";
  sheet.freezePanes.freezeRows(5);
  sheet.freezePanes.freezeColumns(3);
  setColumnWidths(sheet, { A: 65, B: 250, C: 90, D: 105, E: 115, F: 115, G: 115, H: 75, I: 100, J: 85, K: 105, L: 85, M: 95 });
  sheet.getRange("5:5").format.rowHeightPx = 42;
});

// Перенос баллов между разделами
styleTitle(transferSheet, "Перенос баллов между разделами", "Способ переноса выбирается на листе «Настройки». Излишек выше 25 баллов закрывает дефицит до порога 15.");
transferSheet.getRange("A5:AK5").values = [[
  "№ п/п", "ФИО", "Группа", "ЛР-1 до переноса", "ЛР-2 до переноса", "ЛР-3 до переноса", "Излишек", "Дефицит ЛР-1", "Дефицит ЛР-2", "Дефицит ЛР-3", "Общий дефицит", "Работ с дефицитом",
  "Перенос в ЛР-1", "Перенос в ЛР-2", "Перенос в ЛР-3", "ЛР-1 после", "ЛР-2 после", "ЛР-3 после", "Статус ЛР-1", "Статус ЛР-2", "Статус ЛР-3",
  "Проп. ЛР-1", "Проп. ЛР-2", "Проп. ЛР-3", "Равн. шаг 1 ЛР-1", "Равн. шаг 1 ЛР-2", "Равн. шаг 1 ЛР-3", "Остаток 1", "Дефицитов 1",
  "Равн. шаг 2 ЛР-1", "Равн. шаг 2 ЛР-2", "Равн. шаг 2 ЛР-3", "Остаток 2", "Дефицитов 2", "Равн. итог ЛР-1", "Равн. итог ЛР-2", "Равн. итог ЛР-3",
]];
populateStudentIdentity(transferSheet);
const transferFormulas = [
  ["D", lookupFormula("ЛР-1", "K")], ["E", lookupFormula("ЛР-2", "K")], ["F", lookupFormula("ЛР-3", "K")],
  ["G", `=MAX(D${ROW_FIRST}-'Настройки'!$B$16,0)+MAX(E${ROW_FIRST}-'Настройки'!$B$16,0)+MAX(F${ROW_FIRST}-'Настройки'!$B$16,0)`],
  ["H", `=MAX('Настройки'!$B$17-MIN(D${ROW_FIRST},'Настройки'!$B$16),0)`],
  ["I", `=MAX('Настройки'!$B$17-MIN(E${ROW_FIRST},'Настройки'!$B$16),0)`],
  ["J", `=MAX('Настройки'!$B$17-MIN(F${ROW_FIRST},'Настройки'!$B$16),0)`],
  ["K", `=SUM(H${ROW_FIRST}:J${ROW_FIRST})`], ["L", `=COUNTIF(H${ROW_FIRST}:J${ROW_FIRST},">0")`],
  ["V", `=IF(K${ROW_FIRST}=0,0,MIN(H${ROW_FIRST},MIN(G${ROW_FIRST},K${ROW_FIRST})*H${ROW_FIRST}/K${ROW_FIRST}))`],
  ["W", `=IF(K${ROW_FIRST}=0,0,MIN(I${ROW_FIRST},MIN(G${ROW_FIRST},K${ROW_FIRST})*I${ROW_FIRST}/K${ROW_FIRST}))`],
  ["X", `=IF(K${ROW_FIRST}=0,0,MIN(J${ROW_FIRST},MIN(G${ROW_FIRST},K${ROW_FIRST})*J${ROW_FIRST}/K${ROW_FIRST}))`],
  ["Y", `=IF(L${ROW_FIRST}=0,0,MIN(H${ROW_FIRST},MIN(G${ROW_FIRST},K${ROW_FIRST})/L${ROW_FIRST}))`],
  ["Z", `=IF(L${ROW_FIRST}=0,0,MIN(I${ROW_FIRST},MIN(G${ROW_FIRST},K${ROW_FIRST})/L${ROW_FIRST}))`],
  ["AA", `=IF(L${ROW_FIRST}=0,0,MIN(J${ROW_FIRST},MIN(G${ROW_FIRST},K${ROW_FIRST})/L${ROW_FIRST}))`],
  ["AB", `=MAX(MIN(G${ROW_FIRST},K${ROW_FIRST})-SUM(Y${ROW_FIRST}:AA${ROW_FIRST}),0)`],
  ["AC", `=COUNTIF(H${ROW_FIRST}:J${ROW_FIRST},">"&MIN(G${ROW_FIRST},K${ROW_FIRST})/MAX(L${ROW_FIRST},1))`],
  ["AD", `=Y${ROW_FIRST}+IF(AC${ROW_FIRST}=0,0,MIN(H${ROW_FIRST}-Y${ROW_FIRST},AB${ROW_FIRST}/AC${ROW_FIRST}))`],
  ["AE", `=Z${ROW_FIRST}+IF(AC${ROW_FIRST}=0,0,MIN(I${ROW_FIRST}-Z${ROW_FIRST},AB${ROW_FIRST}/AC${ROW_FIRST}))`],
  ["AF", `=AA${ROW_FIRST}+IF(AC${ROW_FIRST}=0,0,MIN(J${ROW_FIRST}-AA${ROW_FIRST},AB${ROW_FIRST}/AC${ROW_FIRST}))`],
  ["AG", `=MAX(MIN(G${ROW_FIRST},K${ROW_FIRST})-SUM(AD${ROW_FIRST}:AF${ROW_FIRST}),0)`],
  ["AH", `=IF(AD${ROW_FIRST}<H${ROW_FIRST},1,0)+IF(AE${ROW_FIRST}<I${ROW_FIRST},1,0)+IF(AF${ROW_FIRST}<J${ROW_FIRST},1,0)`],
  ["AI", `=AD${ROW_FIRST}+IF(AH${ROW_FIRST}=0,0,MIN(H${ROW_FIRST}-AD${ROW_FIRST},AG${ROW_FIRST}/AH${ROW_FIRST}))`],
  ["AJ", `=AE${ROW_FIRST}+IF(AH${ROW_FIRST}=0,0,MIN(I${ROW_FIRST}-AE${ROW_FIRST},AG${ROW_FIRST}/AH${ROW_FIRST}))`],
  ["AK", `=AF${ROW_FIRST}+IF(AH${ROW_FIRST}=0,0,MIN(J${ROW_FIRST}-AF${ROW_FIRST},AG${ROW_FIRST}/AH${ROW_FIRST}))`],
  ["M", `=IF('Настройки'!$B$14="Пропорционально",V${ROW_FIRST},AI${ROW_FIRST})`],
  ["N", `=IF('Настройки'!$B$14="Пропорционально",W${ROW_FIRST},AJ${ROW_FIRST})`],
  ["O", `=IF('Настройки'!$B$14="Пропорционально",X${ROW_FIRST},AK${ROW_FIRST})`],
  ["P", `=MIN('Настройки'!$B$16,MIN(D${ROW_FIRST},'Настройки'!$B$16)+M${ROW_FIRST})`],
  ["Q", `=MIN('Настройки'!$B$16,MIN(E${ROW_FIRST},'Настройки'!$B$16)+N${ROW_FIRST})`],
  ["R", `=MIN('Настройки'!$B$16,MIN(F${ROW_FIRST},'Настройки'!$B$16)+O${ROW_FIRST})`],
  ["S", `=IF(AND(P${ROW_FIRST}>='Настройки'!$B$17,${lookupExpr("ЛР-1", "L")}="а"),"а","н/а")`],
  ["T", `=IF(AND(Q${ROW_FIRST}>='Настройки'!$B$17,${lookupExpr("ЛР-2", "L")}="а"),"а","н/а")`],
  ["U", `=IF(AND(R${ROW_FIRST}>='Настройки'!$B$17,${lookupExpr("ЛР-3", "L")}="а"),"а","н/а")`],
];
for (const [column, formula] of transferFormulas) {
  transferSheet.getRange(`${column}${ROW_FIRST}`).formulas = [[formula]];
  transferSheet.getRange(`${column}${ROW_FIRST}:${column}${ROW_LAST}`).fillDown();
}
styleBase(transferSheet, "A2:AK205");
styleHeader(transferSheet, "A5:AK5");
transferSheet.getRange(`D${ROW_FIRST}:U${ROW_LAST}`).format.fill = COLORS.blue;
transferSheet.getRange(`V${ROW_FIRST}:AK${ROW_LAST}`).format.fill = "#F2F2F2";
transferSheet.getRange(`D${ROW_FIRST}:R${ROW_LAST}`).setNumberFormat("0.00");
addStatusRules(transferSheet.getRange(`S${ROW_FIRST}:U${ROW_LAST}`));
addTable(transferSheet, `A5:AK${ROW_LAST}`, "TransferTable", "TableStyleMedium2");
transferSheet.freezePanes.freezeRows(5);
transferSheet.freezePanes.freezeColumns(3);
setColumnWidths(transferSheet, { A: 65, B: 250, C: 90, D: 105, E: 105, F: 105, G: 85, H: 90, I: 90, J: 90, K: 90, L: 95, M: 95, N: 95, O: 95, P: 95, Q: 95, R: 95, S: 90, T: 90, U: 90 });
transferSheet.getRange("V:AK").format.columnWidthPx = 82;
transferSheet.getRange("5:5").format.rowHeightPx = 42;

// Сводная ведомость
styleTitle(summarySheet, "Сводная ведомость", "Баллы подтягиваются по ФИО, поэтому сортировка и фильтрация рабочих листов не нарушают связи.");
summarySheet.getRange("A5:S5").values = [[
  "№ п/п", "ФИО", "Группа", "Дата ЛР-1", "Балл ЛР-1", "Статус ЛР-1", "Дата ЛР-2", "Балл ЛР-2", "Статус ЛР-2", "Дата ЛР-3", "Балл ЛР-3", "Статус ЛР-3", "Сумма до переноса", "Баллы после переноса", "Посещаемость", "Баллы посещения", "Штраф", "Семестровый балл", "Автомат",
]];
populateStudentIdentity(summarySheet);
for (const [column, formula] of [
  ["D", lookupFormula("ЛР-1", "D")], ["E", lookupFormula("ЛР-1", "K")], ["F", lookupFormula("Перенос", "S")],
  ["G", lookupFormula("ЛР-2", "D")], ["H", lookupFormula("ЛР-2", "K")], ["I", lookupFormula("Перенос", "T")],
  ["J", lookupFormula("ЛР-3", "D")], ["K", lookupFormula("ЛР-3", "K")], ["L", lookupFormula("Перенос", "U")],
]) {
  summarySheet.getRange(`${column}${ROW_FIRST}`).formulas = [[formula]];
  summarySheet.getRange(`${column}${ROW_FIRST}:${column}${ROW_LAST}`).fillDown();
}
summarySheet.getRange(`M${ROW_FIRST}`).formulas = [[`=SUM(E${ROW_FIRST},H${ROW_FIRST},K${ROW_FIRST})`]];
summarySheet.getRange(`M${ROW_FIRST}:M${ROW_LAST}`).fillDown();
summarySheet.getRange(`N${ROW_FIRST}`).formulas = [[`=SUM(${lookupExpr("Перенос", "P")},${lookupExpr("Перенос", "Q")},${lookupExpr("Перенос", "R")})`]];
summarySheet.getRange(`N${ROW_FIRST}:N${ROW_LAST}`).fillDown();
summarySheet.getRange(`O${ROW_FIRST}`).formulas = [[lookupFormula("Посещаемость", "AL")]];
summarySheet.getRange(`O${ROW_FIRST}:O${ROW_LAST}`).fillDown();
summarySheet.getRange(`P${ROW_FIRST}`).formulas = [[lookupFormula("Посещаемость", "AM")]];
summarySheet.getRange(`P${ROW_FIRST}:P${ROW_LAST}`).fillDown();
summarySheet.getRange(`Q${ROW_FIRST}`).formulas = [[lookupFormula("Посещаемость", "AN")]];
summarySheet.getRange(`Q${ROW_FIRST}:Q${ROW_LAST}`).fillDown();
summarySheet.getRange(`R${ROW_FIRST}`).formulas = [[`=MAX(0,MIN(85,N${ROW_FIRST}+P${ROW_FIRST}+Q${ROW_FIRST}))`]];
summarySheet.getRange(`R${ROW_FIRST}:R${ROW_LAST}`).fillDown();
summarySheet.getRange(`S${ROW_FIRST}`).formulas = [[`=IF(AND(F${ROW_FIRST}="а",I${ROW_FIRST}="а",L${ROW_FIRST}="а",O${ROW_FIRST}>='Настройки'!$B$9,R${ROW_FIRST}>='Настройки'!$B$13),"да","нет")`]];
summarySheet.getRange(`S${ROW_FIRST}:S${ROW_LAST}`).fillDown();
styleBase(summarySheet, "A2:S205");
styleHeader(summarySheet, "A5:S5");
summarySheet.getRange(`D${ROW_FIRST}:S${ROW_LAST}`).format.fill = COLORS.blue;
addStatusRules(summarySheet.getRange(`F${ROW_FIRST}:L${ROW_LAST}`));
summarySheet.getRange(`S${ROW_FIRST}:S${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "equal", formula: '"да"', format: { fill: COLORS.green, font: { bold: true, color: "#1B5E20" } } });
addTable(summarySheet, `A5:S${ROW_LAST}`, "SummaryTable", "TableStyleMedium2");
summarySheet.getRange(`E${ROW_FIRST}:R${ROW_LAST}`).format.numberFormat = "0.00";
["D", "G", "J"].forEach((column) => (summarySheet.getRange(`${column}${ROW_FIRST}:${column}${ROW_LAST}`).format.numberFormat = "dd/mm/yyyy"));
summarySheet.getRange(`O${ROW_FIRST}:O${ROW_LAST}`).format.numberFormat = "0.0%";
summarySheet.freezePanes.freezeRows(5);
summarySheet.freezePanes.freezeColumns(3);
setColumnWidths(summarySheet, { A: 65, B: 250, C: 90, D: 100, E: 90, F: 90, G: 100, H: 90, I: 90, J: 100, K: 90, L: 90, M: 105, N: 110, O: 105, P: 105, Q: 85, R: 110, S: 85 });
summarySheet.getRange("5:5").format.rowHeightPx = 42;

// Итоговая аттестационная ведомость
styleTitle(finalSheet, "Итоговая аттестационная ведомость", "100-балльная шкала: 75 за разделы, 10 за посещаемость, 15 за экзамен/зачёт.");
finalSheet.getRange("A5:T5").values = [[
  "№ п/п", "ФИО", "Группа", "Раздел 1", "Атт. 1", "Раздел 2", "Атт. 2", "Раздел 3", "Атт. 3", "Сумма разделов", "Посещаемость", "Баллы посещения", "Штраф", "Семестровый балл", "Экзамен/зачёт", "Аттестация", "Итог 100", "Оценка 5", "ECTS", "Автомат",
]];
populateStudentIdentity(finalSheet);
for (const [column, formula] of [
  ["D", lookupFormula("Перенос", "P")], ["E", lookupFormula("Перенос", "S")],
  ["F", lookupFormula("Перенос", "Q")], ["G", lookupFormula("Перенос", "T")],
  ["H", lookupFormula("Перенос", "R")], ["I", lookupFormula("Перенос", "U")],
  ["K", lookupFormula("Посещаемость", "AL")], ["L", lookupFormula("Посещаемость", "AM")], ["M", lookupFormula("Посещаемость", "AN")],
]) {
  finalSheet.getRange(`${column}${ROW_FIRST}`).formulas = [[formula]];
  finalSheet.getRange(`${column}${ROW_FIRST}:${column}${ROW_LAST}`).fillDown();
}
finalSheet.getRange(`J${ROW_FIRST}`).formulas = [[`=SUM(D${ROW_FIRST},F${ROW_FIRST},H${ROW_FIRST})`]];
finalSheet.getRange(`J${ROW_FIRST}:J${ROW_LAST}`).fillDown();
finalSheet.getRange(`N${ROW_FIRST}`).formulas = [[`=MAX(0,MIN(85,J${ROW_FIRST}+L${ROW_FIRST}+M${ROW_FIRST}))`]];
finalSheet.getRange(`N${ROW_FIRST}:N${ROW_LAST}`).fillDown();
finalSheet.getRange(`O${ROW_FIRST}:O${ROW_LAST}`).values = students.map((_, index) => [index === 0 ? 0 : randInt(7, 15)]);
finalSheet.getRange(`P${ROW_FIRST}`).formulas = [[`=IF(AND(E${ROW_FIRST}="а",G${ROW_FIRST}="а",I${ROW_FIRST}="а"),"а","н/а")`]];
finalSheet.getRange(`P${ROW_FIRST}:P${ROW_LAST}`).fillDown();
finalSheet.getRange(`Q${ROW_FIRST}`).formulas = [[`=IF(P${ROW_FIRST}="н/а","",MAX(0,MIN('Настройки'!$B$18,N${ROW_FIRST}+O${ROW_FIRST})))`]];
finalSheet.getRange(`Q${ROW_FIRST}:Q${ROW_LAST}`).fillDown();
finalSheet.getRange(`R${ROW_FIRST}`).formulas = [[`=IF(P${ROW_FIRST}="н/а",2,IF(Q${ROW_FIRST}<'Настройки'!$B$19,2,IF(Q${ROW_FIRST}<'Настройки'!$B$20,3,IF(Q${ROW_FIRST}<'Настройки'!$B$21,4,5))))`]];
finalSheet.getRange(`R${ROW_FIRST}:R${ROW_LAST}`).fillDown();
finalSheet.getRange(`S${ROW_FIRST}`).formulas = [[`=IF(P${ROW_FIRST}="н/а","Z",IF(Q${ROW_FIRST}>=90,"A",IF(Q${ROW_FIRST}>=85,"B",IF(Q${ROW_FIRST}>=75,"C",IF(Q${ROW_FIRST}>=70,"D",IF(Q${ROW_FIRST}>=60,"E","F"))))))`]];
finalSheet.getRange(`S${ROW_FIRST}:S${ROW_LAST}`).fillDown();
finalSheet.getRange(`T${ROW_FIRST}`).formulas = [[`=IF(AND(P${ROW_FIRST}="а",K${ROW_FIRST}>='Настройки'!$B$9,N${ROW_FIRST}>='Настройки'!$B$13),"да","нет")`]];
finalSheet.getRange(`T${ROW_FIRST}:T${ROW_LAST}`).fillDown();
styleBase(finalSheet, "A2:T205");
styleHeader(finalSheet, "A5:T5");
finalSheet.getRange(`D${ROW_FIRST}:N${ROW_LAST}`).format.fill = COLORS.blue;
styleInput(finalSheet, `O${ROW_FIRST}:O${ROW_LAST}`);
finalSheet.getRange(`P${ROW_FIRST}:T${ROW_LAST}`).format.fill = COLORS.blue;
finalSheet.dataValidations.add({ range: `O${ROW_FIRST}:O${ROW_LAST}`, rule: { type: "whole", operator: "between", formula1: 0, formula2: 15 } });
finalSheet.getRange(`O${ROW_FIRST}:O${ROW_LAST}`).conditionalFormats.addCustom(
  `=AND(O${ROW_FIRST}<>"",OR(NOT(ISNUMBER(O${ROW_FIRST})),O${ROW_FIRST}<0,O${ROW_FIRST}>'Настройки'!$B$12,MOD(O${ROW_FIRST},1)<>0))`,
  { fill: COLORS.red, font: { bold: true, color: "#9C0006" } },
);
addStatusRules(finalSheet.getRange(`E${ROW_FIRST}:P${ROW_LAST}`));
finalSheet.getRange(`Q${ROW_FIRST}:Q${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "lessThan", formula: 60, format: { fill: COLORS.red, font: { bold: true, color: "#9C0006" } } });
finalSheet.getRange(`Q${ROW_FIRST}:Q${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "between", formula: [60, 69.999], format: { fill: COLORS.yellow, font: { bold: true, color: "#7F6000" } } });
finalSheet.getRange(`Q${ROW_FIRST}:Q${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "between", formula: [70, 89.999], format: { fill: COLORS.cyan, font: { bold: true, color: "#1F4E78" } } });
finalSheet.getRange(`Q${ROW_FIRST}:Q${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "greaterThanOrEqual", formula: 90, format: { fill: COLORS.green, font: { bold: true, color: "#1B5E20" } } });
finalSheet.getRange(`T${ROW_FIRST}:T${ROW_LAST}`).conditionalFormats.add("cellIs", { operator: "equal", formula: '"да"', format: { fill: COLORS.green, font: { bold: true, color: "#1B5E20" } } });
addTable(finalSheet, `A5:T${ROW_LAST}`, "FinalTable", "TableStyleMedium2");
finalSheet.getRange(`D${ROW_FIRST}:Q${ROW_LAST}`).format.numberFormat = "0.00";
finalSheet.getRange(`K${ROW_FIRST}:K${ROW_LAST}`).format.numberFormat = "0.0%";
finalSheet.freezePanes.freezeRows(5);
finalSheet.freezePanes.freezeColumns(3);
setColumnWidths(finalSheet, { A: 65, B: 250, C: 90, D: 85, E: 75, F: 85, G: 75, H: 85, I: 75, J: 105, K: 100, L: 105, M: 80, N: 110, O: 110, P: 90, Q: 95, R: 85, S: 70, T: 85 });
finalSheet.getRange("5:5").format.rowHeightPx = 42;

// Финальная унификация и экспорт
for (const sheet of [finalSheet, summarySheet, settingsSheet, transferSheet, attendanceSheet, ...labSheets, studentsSheet]) {
  const used = sheet.getUsedRange();
  if (used) used.format.verticalAlignment = "center";
}

workbook.recalculate();

const keyChecks = [
  await workbook.inspect({ kind: "table", range: "Настройки!A5:N27", include: "values,formulas", tableMaxRows: 30, tableMaxCols: 14 }),
  await workbook.inspect({ kind: "table", range: "Посещаемость!A5:AO10", include: "values,formulas", tableMaxRows: 10, tableMaxCols: 41 }),
  await workbook.inspect({ kind: "table", range: "ЛР-1!A5:M10", include: "values,formulas", tableMaxRows: 10, tableMaxCols: 13 }),
  await workbook.inspect({ kind: "table", range: "Перенос!A5:U10", include: "values,formulas", tableMaxRows: 10, tableMaxCols: 21 }),
  await workbook.inspect({ kind: "table", range: "Итоговая!A5:T12", include: "values,formulas", tableMaxRows: 12, tableMaxCols: 20 }),
];
for (const check of keyChecks) console.log(check.ndjson);

const formulaErrors = await workbook.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!",
  options: { useRegex: true, maxResults: 300 },
  summary: "final formula error scan",
});
console.log(formulaErrors.ndjson);

const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(OUTPUT_PATH);

const reloaded = await SpreadsheetFile.importXlsx(await FileBlob.load(OUTPUT_PATH));
reloaded.recalculate();
const reloadErrors = await reloaded.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!",
  options: { useRegex: true, maxResults: 300 },
  summary: "reloaded formula error scan",
});
console.log(reloadErrors.ndjson);

const renderSpecs = [
  ["Итоговая", "A1:T18", "final"],
  ["Сводная", "A1:S18", "summary"],
  ["Настройки", "A1:N49", "settings"],
  ["Перенос", "A1:U18", "transfer"],
  ["Посещаемость", "A1:AO14", "attendance"],
  ["ЛР-1", "A1:M14", "lab1"],
  ["ЛР-2", "A1:M14", "lab2"],
  ["ЛР-3", "A1:M14", "lab3"],
  ["Студенты", "A1:C20", "students"],
];
for (const [sheetName, range, fileName] of renderSpecs) {
  const preview = await reloaded.render({ sheetName, range, scale: 1, format: "png" });
  await fs.writeFile(`${PREVIEW_DIR}/${fileName}.png`, new Uint8Array(await preview.arrayBuffer()));
}

console.log(JSON.stringify({ output: OUTPUT_PATH, previewDir: PREVIEW_DIR }));
