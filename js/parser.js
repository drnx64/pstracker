/*
  parser.js — turns fast, loose text input into structured tasks.

  This file exists specifically to solve the "typing everything into Excel
  takes forever" problem. Three entry points, all funnel into the same
  parseLine():

    1. Quick-add bar (single line, immediate)
    2. Bulk paste (many lines at once, e.g. pasted from an old tracker)
    3. CSV import (structured columns, for a full one-time migration)

  QUICK-ADD SHORTHAND FORMAT:
    <Subject> <Title> @ <date> [!priority] [#notes]

  Examples:
    "Calc2 Problem Set 5 @ Oct 12"
    "Physics Lab Report 3 @ tomorrow !high"
    "CE101 Reading quiz @ 10/15 !low #covers ch.4-5"

  Subject is matched case-insensitively against existing subjects. If it
  doesn't match anything, parseLine() flags it as unknownSubject so the
  UI can ask "new subject or typo?" instead of silently creating dupes
  like "Calc2" and "calc 2".

  FUTURE UPDATE NOTE:
  - Date parsing below is intentionally simple (today/tomorrow/weekday/
    common numeric+month formats). If this starts misparsing dates often,
    swap parseDateToken() for a small dedicated library — just keep the
    function signature (string -> Date|null) the same.
*/

const MONTH_NAMES = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const WEEKDAY_NAMES = ["sun","mon","tue","wed","thu","fri","sat"];

// Normalize a string for fuzzy comparison: lowercase, strip spaces/hyphens/underscores
function normalizeName(s) {
  return s.toLowerCase().replace(/[\s\-_]/g, "");
}

function parseDateToken(token) {
  if (!token) return null;
  const t = token.trim().toLowerCase();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (t === "today") return new Date(today);
  if (t === "tomorrow" || t === "tom") {
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return d;
  }

  // Weekday with optional offset suffix: "mon", "thur2", "fri3"
  // Mon2 = Monday 2 weeks from now (not next week)
  const wdMatch = t.match(/^(sun|mon|tue|wed|thu(r?s?)?|fri|sat)(\d+)?$/);
  if (wdMatch) {
    const wdIndex = WEEKDAY_NAMES.findIndex((w) => w.startsWith(wdMatch[1].slice(0, 3)));
    if (wdIndex !== -1) {
      const d = new Date(today);
      if (wdMatch[3]) {
        // Has offset number: "mon2" = 2 occurrences from now
        const occurrences = parseInt(wdMatch[3]);
        const diff = (wdIndex - d.getDay() + 7) % 7 || 7;
        d.setDate(d.getDate() + diff + (occurrences - 1) * 7);
      } else {
        // Plain weekday: if it's today, go to next week
        const diff = (wdIndex - d.getDay() + 7) % 7 || 7;
        d.setDate(d.getDate() + diff);
      }
      return d;
    }
  }

  // "Oct 12" or "Oct 12 2026"
  const monthMatch = t.match(/^([a-z]{3,})\s+(\d{1,2})(?:\s*,?\s*(\d{4}))?$/);
  if (monthMatch) {
    const mi = MONTH_NAMES.findIndex((m) => monthMatch[1].startsWith(m));
    if (mi !== -1) {
      const year = monthMatch[3] ? parseInt(monthMatch[3]) : today.getFullYear();
      const d = new Date(year, mi, parseInt(monthMatch[2]));
      if (!monthMatch[3] && d < today) d.setFullYear(year + 1);
      return d;
    }
  }

  // "10/12" or "10/12/2026" or "10-12-2026"
  const numMatch = t.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (numMatch) {
    const year = numMatch[3]
      ? (numMatch[3].length === 2 ? 2000 + parseInt(numMatch[3]) : parseInt(numMatch[3]))
      : today.getFullYear();
    const d = new Date(year, parseInt(numMatch[1]) - 1, parseInt(numMatch[2]));
    if (!numMatch[3] && d < today) d.setFullYear(year + 1);
    return d;
  }

  // ISO "2026-10-12"
  const isoMatch = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    return new Date(parseInt(isoMatch[1]), parseInt(isoMatch[2]) - 1, parseInt(isoMatch[3]));
  }

  const fallback = new Date(token);
  return isNaN(fallback) ? null : fallback;
}

function parseLine(line, existingSubjects) {
  const raw = line.trim();
  if (!raw) return null;

  const result = {
    subjectName: null,
    subjectId: null,
    unknownSubject: false,
    title: "",
    deadline: null,
    priority: "med",
    notes: "",
    error: null
  };

  let working = raw;

  // notes: everything after a standalone '#'
  const notesMatch = working.match(/#(.+)$/);
  if (notesMatch) {
    result.notes = notesMatch[1].trim();
    working = working.slice(0, notesMatch.index).trim();
  }

  // priority: !high / !med / !low (also accepts !h !m !l)
  const priMatch = working.match(/!(\w+)\b/i);
  if (priMatch) {
    const p = priMatch[1].toLowerCase();
    if (p.startsWith("h")) result.priority = "high";
    else if (p.startsWith("l")) result.priority = "low";
    else result.priority = "med";
    working = (working.slice(0, priMatch.index) + working.slice(priMatch.index + priMatch[0].length)).trim();
  }

  // date: everything after '@'
  const atIndex = working.indexOf("@");
  if (atIndex !== -1) {
    const dateToken = working.slice(atIndex + 1).trim();
    result.deadline = parseDateToken(dateToken);
    if (!result.deadline) result.error = `Couldn't understand date "${dateToken}"`;
    working = working.slice(0, atIndex).trim();
  }

  // If no subjects exist yet, treat the whole input as a task title
  // (don't guess the first word is a subject name).
  if (existingSubjects.length === 0) {
    result.subjectName = null;
    result.title = working;
    return result;
  }

  // subject: first word; title: the rest
  const spaceIndex = working.indexOf(" ");
  if (spaceIndex === -1) {
    result.subjectName = working;
    result.title = "";
    result.error = result.error || "Missing task title";
  } else {
    result.subjectName = working.slice(0, spaceIndex);
    result.title = working.slice(spaceIndex + 1).trim();
  }

  const match = existingSubjects.find(
    (s) => normalizeName(s.name) === normalizeName(result.subjectName)
  );
  if (match) {
    result.subjectId = match.id;
  } else {
    result.unknownSubject = true;
  }

  return result;
}

// Bulk paste: one parsed line per non-empty input line.
function parseBulkText(text, existingSubjects) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => parseLine(l, existingSubjects));
}

// CSV import: expects headers subject,title,deadline,priority,notes
// (priority and notes columns are optional).
function parseCSV(csvText, existingSubjects) {
  const lines = csvText.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idx = {
    subject: headers.indexOf("subject"),
    title: headers.indexOf("title"),
    deadline: headers.indexOf("deadline"),
    priority: headers.indexOf("priority"),
    notes: headers.indexOf("notes")
  };
  if (idx.subject === -1 || idx.title === -1 || idx.deadline === -1) {
    throw new Error("CSV needs at least: subject, title, deadline columns");
  }

  return lines.slice(1).map((line) => {
    // naive split is fine here: student-authored CSVs rarely contain
    // embedded commas in a plain problem-set tracker.
    const cols = line.split(",").map((c) => c.trim());
    const subjectName = cols[idx.subject];
    const match = existingSubjects.find(
      (s) => normalizeName(s.name) === normalizeName(subjectName)
    );
    return {
      subjectName,
      subjectId: match ? match.id : null,
      unknownSubject: !match,
      title: cols[idx.title],
      deadline: parseDateToken(cols[idx.deadline]),
      priority: idx.priority !== -1 && cols[idx.priority] ? cols[idx.priority].toLowerCase() : "med",
      notes: idx.notes !== -1 ? cols[idx.notes] || "" : "",
      error: null
    };
  });
}
