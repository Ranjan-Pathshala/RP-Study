/**
 * Ranjan Pathshala Study Hub — Production Google Apps Script Backend
 *
 * Host frontend on GitHub Pages + backend on Google Apps Script (free, serverless).
 *
 * SETUP (3 minutes):
 * 1. Open Google Sheets -> Create a blank spreadsheet -> Extensions -> Apps Script.
 * 2. Delete default code in Code.gs and paste this entire file.
 * 3. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 4. Copy the Web App URL (https://script.google.com/macros/s/.../exec).
 * 5. In your GitHub repo: Settings -> Secrets and variables -> Actions -> Variables:
 *      - Add variable: VITE_APPS_SCRIPT_URL = <your Web App URL>
 * 6. Push to main (or re-run GitHub Actions workflow) -> your site is live!
 */

var SHEET_USERS = 'Users';
var SHEET_WORKSPACES = 'Workspaces';
var SHEET_GROUPS = 'Groups';
var SHEET_MESSAGES = 'GroupMessages';
var SHEET_SHARES = 'SharedRoutines';
var SHEET_RESETS = 'ResetCodes';
var SHEET_RATES = 'RateLimits';

var CHUNK_SIZE = 45000;
var MAX_CHUNKS = 4;
var SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
var DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
var BUILTIN_PRESETS = getBuiltInPresets_();

var SHEETS_SCHEMA_VERSION_ = '2026-12-21-all-22-v1';
var INTERNAL_HEADERS_ = ['id', 'updatedAt', 'c0', 'c1', 'c2', 'c3'];
var INTERNAL_TABS_ = [
  SHEET_USERS,
  SHEET_WORKSPACES,
  SHEET_GROUPS,
  SHEET_MESSAGES,
  SHEET_SHARES,
  SHEET_RESETS,
  SHEET_RATES,
];

function doGet() {
  var sheetInfo = null;
  try {
    var s = ensureAllSheets_(true);
    sheetInfo = {
      readableCount: s.readableCount,
      internalCount: s.internalCount,
      createdCount: s.created.length,
    };
  } catch (err) {
    sheetInfo = { ready: false };
  }
  return jsonResponse_({
    ok: true,
    service: 'ranjan-pathshala-apps-script',
    time: new Date().toISOString(),
    sheets: sheetInfo,
  });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '{}';
    var payload = JSON.parse(raw);
    var routeRaw = String(payload.route || '/api/health');
    var method = String(payload.method || 'GET').toUpperCase();
    var token = payload.token ? String(payload.token) : '';
    var body = sanitizeDeep_(payload.body || {}, 0);

    var qIdx = routeRaw.indexOf('?');
    var route = qIdx >= 0 ? routeRaw.slice(0, qIdx) : routeRaw;
    var query = parseQuery_(qIdx >= 0 ? routeRaw.slice(qIdx + 1) : '');

    if (route === '/api/health' && method === 'GET') {
      try {
        ensureAllSheets_(true);
      } catch (initErr) {
        // non-fatal
      }
      return jsonResponse_({ ok: true, status: 200, time: new Date().toISOString() });
    }

    var isMutating = method !== 'GET';
    if (isMutating) {
      var lock = LockService.getScriptLock();
      try {
        lock.waitLock(25000);
      } catch (lockErr) {
        return jsonResponse_({
          status: 503,
          error: 'Server is busy saving another update. Please wait a second and retry.',
        });
      }
      try {
        try { ensureAllSheetsOnce_(); } catch (initErr) { /* non-fatal */ }
        return jsonResponse_(dispatchRoute_(route, method, query, token, body));
      } finally {
        lock.releaseLock();
      }
    }
    try { ensureAllSheetsOnce_(); } catch (initErr) { /* non-fatal */ }
    return jsonResponse_(dispatchRoute_(route, method, query, token, body));
  } catch (err) {
    return jsonResponse_({
      status: 500,
      error: (err && err.message) ? String(err.message) : 'Internal server error.',
    });
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// ---------------------------------------------------------------------------
// Spreadsheet Storage Layer (Chunked JSON to avoid 50,000-char cell limit)
// ---------------------------------------------------------------------------
function getSpreadsheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var props = PropertiesService.getScriptProperties();
  var storedId = props.getProperty('DB_SPREADSHEET_ID');
  if (storedId) {
    try {
      return SpreadsheetApp.openById(storedId);
    } catch (e) {
      // recreate below if deleted
    }
  }
  ss = SpreadsheetApp.create('Ranjan Pathshala Study Hub DB');
  props.setProperty('DB_SPREADSHEET_ID', ss.getId());
  return ss;
}

function ensureSheet_(name, headers) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    if (INTERNAL_TABS_.indexOf(name) >= 0) {
      try {
        sheet.hideSheet();
      } catch (e) {
        // ignore if sole visible sheet
      }
    }
  } else if (sheet.getLastRow() === 0 && Array.isArray(headers) && headers.length > 0) {
    sheet.appendRow(headers);
  }
  return sheet;
}

function readAllJsonRows_(sheetName) {
  var headers = ['id', 'updatedAt', 'c0', 'c1', 'c2', 'c3'];
  var sheet = ensureSheet_(sheetName, headers);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, 2 + MAX_CHUNKS).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var id = String(values[i][0] || '').trim();
    if (!id) continue;
    var joined = '';
    for (var c = 0; c < MAX_CHUNKS; c++) {
      joined += String(values[i][2 + c] || '');
    }
    try {
      out.push({ rowIndex: i + 2, id: id, data: JSON.parse(joined) });
    } catch (e) {
      // skip corrupted row
    }
  }
  return out;
}

function getJsonRecord_(sheetName, id) {
  var rows = readAllJsonRows_(sheetName);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].id === id) return rows[i];
  }
  return null;
}

function upsertJsonRecord_(sheetName, id, obj) {
  var headers = ['id', 'updatedAt', 'c0', 'c1', 'c2', 'c3'];
  var sheet = ensureSheet_(sheetName, headers);
  var serialized = JSON.stringify(obj);
  if (serialized.length > CHUNK_SIZE * MAX_CHUNKS) {
    throw new Error('Workspace size limit exceeded. Export and archive old entries.');
  }
  var chunks = [];
  for (var c = 0; c < MAX_CHUNKS; c++) {
    chunks.push(serialized.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE));
  }
  var rowValues = [id, new Date().toISOString()].concat(chunks);
  var existing = getJsonRecord_(sheetName, id);
  if (existing) {
    sheet.getRange(existing.rowIndex, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }
  try {
    sheet.hideSheet();
  } catch (e) {
    // ignore if sole visible sheet
  }
  try {
    if (sheetName === SHEET_USERS && obj && obj.id) {
      syncReadableUserRow_(obj);
    } else if (sheetName === SHEET_GROUPS && obj && obj.id) {
      syncReadableGroupRow_(obj);
    } else if (sheetName === SHEET_MESSAGES && Array.isArray(obj)) {
      syncReadableMessages_(id, obj);
    }
  } catch (e) {
    // readable mirror errors never block primary save
  }
}

function deleteJsonRecord_(sheetName, id) {
  var existing = getJsonRecord_(sheetName, id);
  if (!existing) return;
  var sheet = ensureSheet_(sheetName, ['id', 'updatedAt', 'c0', 'c1', 'c2', 'c3']);
  sheet.deleteRow(existing.rowIndex);
  try {
    if (sheetName === SHEET_GROUPS) {
      replaceReadableRowsByKey_('Study Groups', READABLE_HEADERS_['Study Groups'], 0, id, []);
    } else if (sheetName === SHEET_MESSAGES) {
      replaceReadableRowsByKey_('Group Chat', READABLE_HEADERS_['Group Chat'], 0, id, []);
    }
  } catch (e) {
    // non-fatal
  }
}

// ---------------------------------------------------------------------------
// Human-Readable Google Sheets Mirror (Zero Raw JSON in Visible Tabs)
// ---------------------------------------------------------------------------
var READABLE_HEADERS_ = {
  'Accounts': ['User ID', 'Name', 'Email', 'Target Exam', 'Joined Date'],
  'Daily Tasks': ['User Email', 'Task ID', 'Date', 'Start', 'End', 'Subject', 'Task Name', 'Status', 'Priority', 'Linked Tracker', 'Notes', 'Link'],
  'Master Routine': ['User Email', 'Day', 'Start', 'End', 'Subject', 'Default Task', 'Priority'],
  'Mock CBT Logs': ['User Email', 'Date', 'Test Title', 'Test Type', 'Section', 'Exam Pattern', 'English', 'Reasoning', 'GK / GA', 'Total', 'Max Marks', 'Percentile %', 'Wrong', 'Guessed', 'Weak Topics', 'Test Link'],
  'Skill Practice Logs': ['User Email', 'Date', 'WPM', 'Error %', 'Passage / Drill Type', 'Notes'],
  'PYQ Checklist': ['User Email', 'Shift ID', 'English', 'Reasoning', 'GK / GA', 'Full CBT', 'Score'],
  '30-Day GK': ['User Email', 'Day #', 'Done', 'Revised'],
  'Exams': ['User Email', 'Exam ID', 'Exam Title', 'Exam Date'],
  'Goals': ['User Email', 'Goal Title', 'Subject', 'Range', 'Per Day', 'Duration (min)', 'Start Date', 'Preferred Time', 'Fit Mode'],
  'Reflections': ['User Email', 'Date', 'Mood / Score', 'Sleep (hrs)', 'Energy', 'Journal'],
  'Flashcards': ['User Email', 'Subject', 'Question', 'Answer', 'Next Review', 'Interval (days)'],
  'Settings': ['User Email', 'Setting', 'Value'],
  'Steno Attendance': ['User Email', 'Date', 'Status', 'Class Topic / Dictation', 'Updated At'],
  'Study Groups': ['Group ID', 'Group Name', 'Exam Focus', 'Invite Code', 'Admin', 'Members', 'Pinned Notice', 'Created At'],
  'Group Chat': ['Group ID', 'Sender', 'Message', 'Sent At'],
};

function safeCell_(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') return isFinite(val) ? val : 0;
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  var s = String(val);
  // Protect free-text cells from spreadsheet formula injection
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s.slice(0, 4000);
}

function yesNo_(b) {
  return b ? 'Yes' : 'No';
}

function ensureReadableSheet_(tabName, headers) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#312e81')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function replaceReadableRowsByKey_(tabName, headers, keyColIdx, keyValue, newRows) {
  var sheet = ensureReadableSheet_(tabName, headers);
  var keyStr = String(keyValue || '');
  var lastRow = sheet.getLastRow();
  var kept = [];
  if (lastRow >= 2) {
    var existing = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i][keyColIdx] || '') !== keyStr) {
        kept.push(existing[i]);
      }
    }
  }
  var finalRows = kept.concat(newRows);
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (finalRows.length > 0) {
    sheet.getRange(2, 1, finalRows.length, headers.length).setValues(finalRows);
  }
}

function userEmailForId_(userId) {
  var rec = getJsonRecord_(SHEET_USERS, userId);
  return rec && rec.data && rec.data.email ? String(rec.data.email) : String(userId);
}

function syncReadableUserRow_(u) {
  var row = [
    safeCell_(u.id),
    safeCell_(u.name),
    safeCell_(u.email),
    safeCell_(u.targetExam || ''),
    safeCell_(u.createdAt ? String(u.createdAt).slice(0, 10) : ''),
  ];
  replaceReadableRowsByKey_('Accounts', READABLE_HEADERS_['Accounts'], 0, u.id, [row]);
}

function syncReadableGroupRow_(g) {
  var memberNames = Array.isArray(g.members)
    ? g.members.map(function (m) { return m.name || m.email || ''; }).filter(Boolean).join(', ')
    : '';
  var row = [
    safeCell_(g.id),
    safeCell_(g.name),
    safeCell_(g.examFocus || ''),
    safeCell_(g.inviteCode || ''),
    safeCell_(g.adminName || ''),
    safeCell_(memberNames),
    safeCell_(g.pinnedNotice || ''),
    safeCell_(g.createdAt ? String(g.createdAt).slice(0, 10) : ''),
  ];
  replaceReadableRowsByKey_('Study Groups', READABLE_HEADERS_['Study Groups'], 0, g.id, [row]);
}

function syncReadableMessages_(groupId, msgs) {
  var rows = msgs.map(function (m) {
    return [
      safeCell_(groupId),
      safeCell_(m.userName || m.userId || ''),
      safeCell_(m.text || ''),
      safeCell_(m.createdAt ? String(m.createdAt).replace('T', ' ').slice(0, 16) : ''),
    ];
  });
  replaceReadableRowsByKey_('Group Chat', READABLE_HEADERS_['Group Chat'], 0, groupId, rows);
}

function syncReadableWorkspace_(userId, ws) {
  var email = userEmailForId_(userId);
  var extras = ws.extras || {};

  // 1. Daily Tasks
  var taskRows = (ws.tasks || []).map(function (t) {
    var linkStr = '';
    if (t.linkedTracker && t.linkedTracker.kind) {
      var secs = Array.isArray(t.linkedTracker.sections) && t.linkedTracker.sections.length > 0
        ? t.linkedTracker.sections.join(' + ')
        : (t.linkedTracker.section || '');
      linkStr = t.linkedTracker.kind + (secs ? ' (' + secs + ')' : '') + ': ' + (t.linkedTracker.label || t.linkedTracker.id || '');
    }
    return [
      safeCell_(email),
      safeCell_(t.id || ''),
      safeCell_(t.date || ''),
      safeCell_(t.startTime || ''),
      safeCell_(t.endTime || ''),
      safeCell_(t.subject || ''),
      safeCell_(t.taskName || ''),
      safeCell_(t.status || 'Pending'),
      safeCell_(t.priority || 'Q2'),
      safeCell_(linkStr),
      safeCell_(t.notes || ''),
      safeCell_(t.refLink || ''),
    ];
  });
  replaceReadableRowsByKey_('Daily Tasks', READABLE_HEADERS_['Daily Tasks'], 0, email, taskRows);

  // 2. Master Routine
  var slotRows = (ws.masterSlots || []).map(function (s) {
    return [
      safeCell_(email),
      safeCell_(s.dayOfWeek || ''),
      safeCell_(s.startTime || ''),
      safeCell_(s.endTime || ''),
      safeCell_(s.subject || ''),
      safeCell_(s.defaultTask || ''),
      safeCell_(s.priority || 'Q2'),
    ];
  });
  replaceReadableRowsByKey_('Master Routine', READABLE_HEADERS_['Master Routine'], 0, email, slotRows);

  // 3. Mock CBT Logs (Full & Sectional)
  var mockRows = (extras.mockLogs || []).map(function (m) {
    var isSec = m.testKind === 'sectional';
    return [
      safeCell_(email),
      safeCell_(m.date || ''),
      safeCell_(m.title || ''),
      isSec ? 'Sectional' : 'Full CBT',
      isSec ? safeCell_(m.sectionKey || 'mixed') : 'All',
      safeCell_(m.templateId || 'ssc-steno'),
      Number(m.eng) || 0,
      Number(m.reas) || 0,
      Number(m.gk) || 0,
      Number(m.total) || 0,
      Number(m.sectionMax || m.totalMax || 200),
      Number(m.percentile) || 0,
      Number(m.wrongCount) || 0,
      Number(m.guessedCount) || 0,
      safeCell_(Array.isArray(m.weakTopics) ? m.weakTopics.join(', ') : ''),
      safeCell_(m.testUrl || ''),
    ];
  });
  replaceReadableRowsByKey_('Mock CBT Logs', READABLE_HEADERS_['Mock CBT Logs'], 0, email, mockRows);

  // 4. Skill Practice Logs
  var skillRows = (extras.rpSkillLogs || []).map(function (r) {
    return [
      safeCell_(email),
      safeCell_(r.date || ''),
      Number(r.wpm) || 0,
      Number(r.errorPct) || 0,
      safeCell_(r.passageType || ''),
      safeCell_(r.notes || ''),
    ];
  });
  replaceReadableRowsByKey_('Skill Practice Logs', READABLE_HEADERS_['Skill Practice Logs'], 0, email, skillRows);

  // 5. PYQ Checklist
  var pyqMap = extras.pyqProgress || {};
  var pyqRows = Object.keys(pyqMap).map(function (shiftId) {
    var p = pyqMap[shiftId] || {};
    return [
      safeCell_(email),
      safeCell_(shiftId),
      yesNo_(p.english),
      yesNo_(p.reasoning),
      yesNo_(p.ga),
      yesNo_(p.full),
      safeCell_(p.score || ''),
    ];
  });
  replaceReadableRowsByKey_('PYQ Checklist', READABLE_HEADERS_['PYQ Checklist'], 0, email, pyqRows);

  // 6. 30-Day GK Checklist
  var gkMap = ws.gkProgress || {};
  var gkRows = Object.keys(gkMap)
    .sort(function (a, b) { return Number(a) - Number(b); })
    .map(function (dayKey) {
      var g = gkMap[dayKey] || {};
      return [safeCell_(email), Number(dayKey), yesNo_(g.done), yesNo_(g.revised)];
    });
  replaceReadableRowsByKey_('30-Day GK', READABLE_HEADERS_['30-Day GK'], 0, email, gkRows);

  // 7. Exams
  var examRows = (ws.exams || []).map(function (ex) {
    return [safeCell_(email), safeCell_(ex.id || ''), safeCell_(ex.title || ''), safeCell_(ex.date || '')];
  });
  replaceReadableRowsByKey_('Exams', READABLE_HEADERS_['Exams'], 0, email, examRows);

  // 8. Goals
  var goalRows = (extras.goalPlans || []).map(function (gp) {
    return [
      safeCell_(email),
      safeCell_(gp.title || ''),
      safeCell_(gp.subject || ''),
      safeCell_(String(gp.startNum || 1) + ' to ' + String(gp.endNum || 1)),
      Number(gp.perDay) || 0,
      Number(gp.durationMins) || 0,
      safeCell_(gp.startDate || ''),
      safeCell_(gp.preferredStart || ''),
      safeCell_(gp.fitMode || 'existing-slot'),
    ];
  });
  replaceReadableRowsByKey_('Goals', READABLE_HEADERS_['Goals'], 0, email, goalRows);

  // 9. Reflections
  var reflRows = (ws.reflections || []).map(function (rf) {
    return [
      safeCell_(email),
      safeCell_(rf.date || ''),
      safeCell_(rf.score || ''),
      rf.sleepHours !== undefined ? Number(rf.sleepHours) : '',
      safeCell_(rf.energy || ''),
      safeCell_(rf.journal || ''),
    ];
  });
  replaceReadableRowsByKey_('Reflections', READABLE_HEADERS_['Reflections'], 0, email, reflRows);

  // 10. Flashcards
  var cardRows = (ws.flashcards || []).map(function (c) {
    return [
      safeCell_(email),
      safeCell_(c.subject || 'General'),
      safeCell_(c.question || ''),
      safeCell_(c.answer || ''),
      safeCell_(c.nextReviewDate || ''),
      c.intervalDays !== undefined ? Number(c.intervalDays) : '',
    ];
  });
  replaceReadableRowsByKey_('Flashcards', READABLE_HEADERS_['Flashcards'], 0, email, cardRows);

  // 11. Settings (Plain Key-Value Rows)
  var settingRows = [
    [safeCell_(email), 'Active Routine Case', safeCell_(ws.activePresetId || '')],
    [safeCell_(email), 'Pinned Exam Title', safeCell_(ws.pinnedExamTitle || '')],
    [safeCell_(email), 'Mock Exam Pattern', safeCell_(extras.mockTemplateId || 'ssc-steno')],
    [safeCell_(email), 'Auto-Carry Unfinished Tasks', yesNo_(extras.autoCarryOverdue !== false)],
    [safeCell_(email), 'Show Steno Tools', yesNo_(extras.showStenoTools !== false)],
    [safeCell_(email), 'Chronotype', safeCell_(extras.chronotype || 'early-bird')],
    [safeCell_(email), 'Frozen Streak Dates', safeCell_((extras.frozenDates || []).join(', '))],
    [safeCell_(email), 'Custom Drive Link', safeCell_(extras.customDriveUrl || '')],
    [safeCell_(email), 'Shared Routine Code', safeCell_(extras.sharedRoutineCode || '')],
  ];
  replaceReadableRowsByKey_('Settings', READABLE_HEADERS_['Settings'], 0, email, settingRows);

  // 12. Offline Stenography Class Attendance (08:00-11:00 AM Mon-Fri)
  var attRows = (extras.stenoAttendance || []).map(function (a) {
    return [
      safeCell_(email),
      safeCell_(a.date || ''),
      a.status === 'missed' ? 'Missed' : 'Attended',
      safeCell_(a.topic || ''),
      safeCell_(a.updatedAt || ''),
    ];
  });
  replaceReadableRowsByKey_('Steno Attendance', READABLE_HEADERS_['Steno Attendance'], 0, email, attRows);
}

/**
 * Ensures all 15 human-readable visible tabs (with styled headers) and all
 * 7 hidden internal backend sync tabs exist in the active spreadsheet.
 * Safe to call repeatedly; never overwrites existing data.
 */
function ensureAllSheets_(hideInternal) {
  var ss = getSpreadsheet_();
  var existingList = ss.getSheets();
  var byName = {};
  for (var e = 0; e < existingList.length; e++) {
    byName[existingList[e].getName()] = existingList[e];
  }

  var created = [];
  var readableNames = Object.keys(READABLE_HEADERS_);
  // Create visible readable tabs first so hiding internal tabs never hits the "last visible sheet" error.
  for (var r = 0; r < readableNames.length; r++) {
    var tabName = readableNames[r];
    var headers = READABLE_HEADERS_[tabName];
    var rSheet = byName[tabName];
    if (!rSheet) {
      rSheet = ss.insertSheet(tabName);
      byName[tabName] = rSheet;
      created.push(tabName);
    }
    if (rSheet.getLastRow() === 0) {
      rSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      rSheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#312e81')
        .setFontColor('#ffffff');
      rSheet.setFrozenRows(1);
    }
  }

  for (var t = 0; t < INTERNAL_TABS_.length; t++) {
    var iName = INTERNAL_TABS_[t];
    var iSheet = byName[iName];
    if (!iSheet) {
      iSheet = ss.insertSheet(iName);
      byName[iName] = iSheet;
      created.push(iName);
    }
    if (iSheet.getLastRow() === 0) {
      iSheet.appendRow(INTERNAL_HEADERS_);
    }
    if (hideInternal !== false) {
      try {
        iSheet.hideSheet();
      } catch (hideErr) {
        // ignore if sole visible sheet
      }
    }
  }

  try {
    PropertiesService.getScriptProperties().setProperty(
      'SHEETS_INIT_KEY',
      ss.getId() + ':' + SHEETS_SCHEMA_VERSION_
    );
  } catch (propErr) {
    // non-fatal
  }

  return {
    spreadsheetId: ss.getId(),
    readableCount: readableNames.length,
    internalCount: INTERNAL_TABS_.length,
    created: created,
  };
}

function ensureAllSheetsOnce_() {
  var ss = getSpreadsheet_();
  var expectedKey = ss.getId() + ':' + SHEETS_SCHEMA_VERSION_;
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SHEETS_INIT_KEY') === expectedKey) {
    return;
  }
  ensureAllSheets_(true);
}

/**
 * Optional one-click helper to create all 22 sheet tabs and backfill any
 * existing records into the clean human-readable tabs.
 */
function syncAllReadableSheets() {
  var initInfo = ensureAllSheets_(true);
  var users = readAllJsonRows_(SHEET_USERS);
  for (var i = 0; i < users.length; i++) {
    syncReadableUserRow_(users[i].data);
  }
  var workspaces = readAllJsonRows_(SHEET_WORKSPACES);
  for (var w = 0; w < workspaces.length; w++) {
    syncReadableWorkspace_(workspaces[w].id, workspaces[w].data || emptyWorkspace_());
  }
  var groups = readAllJsonRows_(SHEET_GROUPS);
  for (var g = 0; g < groups.length; g++) {
    syncReadableGroupRow_(groups[g].data);
  }
  var messages = readAllJsonRows_(SHEET_MESSAGES);
  for (var m = 0; m < messages.length; m++) {
    if (Array.isArray(messages[m].data)) {
      syncReadableMessages_(messages[m].id, messages[m].data);
    }
  }
  return 'Created ' + initInfo.created.length + ' tab(s) (total ' + (initInfo.readableCount + initInfo.internalCount) + '). Synced ' + users.length + ' user(s), ' + workspaces.length + ' workspace(s), and ' + groups.length + ' group(s) into readable tabs.';
}

// ---------------------------------------------------------------------------
// Security: Password Hashing, HMAC Tokens, Rate Limits & Input Sanitization
// ---------------------------------------------------------------------------
function getSessionSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SESSION_SECRET');
  if (!secret || secret.length < 32) {
    secret = randomHex_(32);
    props.setProperty('SESSION_SECRET', secret);
  }
  return secret;
}

function randomHex_(byteCount) {
  var out = '';
  while (out.length < byteCount * 2) {
    var seed = Utilities.getUuid() + ':' + new Date().getTime() + ':' + Math.random();
    var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed);
    out += bytesToHex_(digest);
  }
  return out.slice(0, byteCount * 2);
}

function bytesToHex_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] < 0 ? bytes[i] + 256 : bytes[i]).toString(16);
    hex += v.length === 1 ? '0' + v : v;
  }
  return hex;
}

function hashPassword_(password, salt) {
  var useSalt = salt || randomHex_(16);
  var state = useSalt + ':' + password;
  for (var i = 0; i < 600; i++) {
    state = bytesToHex_(
      Utilities.computeHmacSha256Signature(state, useSalt + ':rp_kdf_v1')
    );
  }
  return useSalt + ':' + state;
}

function verifyPassword_(password, stored) {
  var parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  var computed = hashPassword_(password, parts[0]);
  return constantTimeEqual_(computed, stored);
}

function constantTimeEqual_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function signSessionToken_(userId) {
  var payload = {
    uid: userId,
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  var encoded = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  var sig = bytesToHex_(Utilities.computeHmacSha256Signature(encoded, getSessionSecret_()));
  return encoded + '.' + sig;
}

function verifySessionToken_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  var expectedSig = bytesToHex_(
    Utilities.computeHmacSha256Signature(parts[0], getSessionSecret_())
  );
  if (!constantTimeEqual_(parts[1], expectedSig)) return null;
  try {
    var decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
    var data = JSON.parse(decoded);
    if (!data || !data.uid || Number(data.exp) < Date.now()) return null;
    return data.uid;
  } catch (e) {
    return null;
  }
}

function checkRateLimit_(bucketKey, maxHits, windowMs) {
  var now = Date.now();
  var rec = getJsonRecord_(SHEET_RATES, bucketKey);
  var entry = rec ? rec.data : { count: 0, resetAt: now + windowMs };
  if (entry.resetAt <= now) {
    entry = { count: 1, resetAt: now + windowMs };
  } else {
    entry.count += 1;
  }
  upsertJsonRecord_(SHEET_RATES, bucketKey, entry);
  return entry.count <= maxHits;
}

function sanitizeDeep_(val, depth) {
  if (depth > 8 || val === null || val === undefined) return val;
  if (typeof val === 'string') return val.slice(0, 12000);
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) {
    return val.slice(0, 500).map(function (item) {
      return sanitizeDeep_(item, depth + 1);
    });
  }
  if (typeof val === 'object') {
    var clean = {};
    var keys = Object.keys(val);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      clean[k] = sanitizeDeep_(val[k], depth + 1);
    }
    return clean;
  }
  return undefined;
}

function sanitizeUrl_(raw) {
  var trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
  return '';
}

function sanitizeExtrasPatch_(rawPatch) {
  if (!rawPatch || typeof rawPatch !== 'object' || Array.isArray(rawPatch)) return {};
  var allowed = [
    'frozenDates', 'customDriveUrl', 'mockLogs', 'rpSkillLogs', 'reasoningSinks',
    'wrongSnippets', 'drillCounters', 'essays', 'editorials', 'translations',
    'formattingAudits', 'judgments', 'examForms', 'importedSlotSignatures',
    'lastBackupAt', 'cbtStrategy', 'cutoffConfig', 'examBagChecklists',
    'pitmanDrills', 'essayQuotes', 'essayRubrics', 'partnerByGroup',
    'savedCaseRoutines', 'chronotype', 'holidayDates', 'passageTracker',
    'legalPhrasebook', 'grammarErrorTally', 'guessTracker', 'pyqMastered',
    'taperModeOverride', 'taperBedtime', 'mockTemplateId', 'syllabusProgress',
    'syllabusCustomTopics', 'pomodoroAutoComplete', 'showStenoTools',
    'sharedRoutineCode', 'goalPlans', 'customCases',
    'uiTheme', 'uiAccent', 'uiLang', 'uiAlarms', 'uiEyeBreak',
    'pyqProgress', 'pyqPystProgress', 'pyqPystAccuracy', 'pyqPyctProgress',
    'pyqMatrixProgress', 'pyqWeeklyLogs', 'customPyqShifts', 'autoCarryOverdue',
    'stenoAttendance', 'preferredExamShift', 'examShiftStart', 'examShiftEnd',
    'dailyStartTimes', 'weeklySubjectTargets'
  ];
  var validAccents = ['indigo', 'emerald', 'cobalt', 'amber', 'rose', 'violet'];
  var out = {};
  for (var i = 0; i < allowed.length; i++) {
    var k = allowed[i];
    if (rawPatch[k] === undefined) continue;
    var val = rawPatch[k];
    if (k === 'customDriveUrl') {
      out[k] = sanitizeUrl_(val);
    } else if (k === 'uiTheme') {
      out[k] = val === 'dark' ? 'dark' : 'light';
    } else if (k === 'uiAccent') {
      out[k] = validAccents.indexOf(String(val)) >= 0 ? String(val) : 'indigo';
    } else if (k === 'uiLang') {
      out[k] = val === 'hi' ? 'hi' : 'en';
    } else if (k === 'uiAlarms' || k === 'uiEyeBreak' || k === 'autoCarryOverdue') {
      out[k] = Boolean(val);
    } else if (k === 'pyqWeeklyLogs' || k === 'customPyqShifts' || k === 'stenoAttendance') {
      out[k] = Array.isArray(val) ? val : [];
    } else if (k === 'preferredExamShift') {
      out[k] = (val === 'afternoon' || val === 'evening' || val === 'custom') ? val : 'morning';
    } else if (k === 'examShiftStart' || k === 'examShiftEnd') {
      var tStr = String(val || '').trim();
      out[k] = /^\d{2}:\d{2}$/.test(tStr) ? tStr : (k === 'examShiftStart' ? '09:00' : '11:00');
    } else if (k === 'mockLogs' && Array.isArray(val)) {
      out[k] = val.slice(0, 500).map(function (m) {
        if (!m || typeof m !== 'object') return m;
        return Object.assign({}, m, { testUrl: m.testUrl ? sanitizeUrl_(m.testUrl) : '' });
      });
    } else if (k === 'examForms' && Array.isArray(val)) {
      out[k] = val.slice(0, 100).map(function (f) {
        if (!f || typeof f !== 'object') return f;
        return Object.assign({}, f, { portalUrl: f.portalUrl ? sanitizeUrl_(f.portalUrl) : '' });
      });
    } else {
      out[k] = val;
    }
  }
  return out;
}

function parseQuery_(qs) {
  var out = {};
  if (!qs) return out;
  var pairs = qs.split('&');
  for (var i = 0; i < pairs.length; i++) {
    var kv = pairs[i].split('=');
    if (kv[0]) {
      try {
        out[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      } catch (e) {
        // Ignore malformed percent-encoding in query string
      }
    }
  }
  return out;
}

function todayISO_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
}

function validDate_(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d) : todayISO_();
}

function addDaysISO_(dateStr, delta) {
  var p = validDate_(dateStr).split('-');
  var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + Number(delta));
  var y = dt.getFullYear();
  var m = ('0' + (dt.getMonth() + 1)).slice(-2);
  var d = ('0' + dt.getDate()).slice(-2);
  return y + '-' + m + '-' + d;
}

function dayNameFromISO_(dateStr) {
  var p = validDate_(dateStr).split('-');
  var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return DAYS_OF_WEEK[dt.getDay()];
}

function cleanTime_(raw) {
  var s = String(raw || '').trim().toUpperCase();
  if (!s) return '09:00';
  var m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    var h = parseInt(m12[1], 10);
    var min = parseInt(m12[2], 10);
    if (m12[3] === 'PM' && h < 12) h += 12;
    if (m12[3] === 'AM' && h === 12) h = 0;
    return ('0' + h).slice(-2) + ':' + ('0' + min).slice(-2);
  }
  var m24 = s.match(/^(\d{1,2}):(\d{2})/);
  if (m24) {
    var h2 = Math.min(23, Math.max(0, parseInt(m24[1], 10)));
    var min2 = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
    return ('0' + h2).slice(-2) + ':' + ('0' + min2).slice(-2);
  }
  return '09:00';
}

function timeToMins_(t) {
  var p = cleanTime_(t).split(':');
  return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
}

function minsToTime_(m) {
  var clamped = Math.max(0, Math.min(23 * 60 + 55, Math.round(m)));
  return ('0' + Math.floor(clamped / 60)).slice(-2) + ':' + ('0' + (clamped % 60)).slice(-2);
}

function hasOverlap_(items, startT, endT, excludeId) {
  var s = timeToMins_(startT);
  var e = timeToMins_(endT);
  if (e <= s) return true;
  for (var i = 0; i < items.length; i++) {
    if (excludeId && items[i].id === excludeId) continue;
    var is = timeToMins_(items[i].startTime);
    var ie = timeToMins_(items[i].endTime);
    if (s < ie && e > is) return true;
  }
  return false;
}

function findNextFreeSlot_(items, durationMins, preferredStart) {
  var dur = Math.max(15, Math.min(360, Number(durationMins) || 45));
  var pref = timeToMins_(preferredStart || '06:00');
  var candidates = [];
  for (var t = pref; t <= 23 * 60 - dur; t += 15) candidates.push(t);
  for (var t2 = 360; t2 < pref; t2 += 15) candidates.push(t2);
  for (var i = 0; i < candidates.length; i++) {
    var st = minsToTime_(candidates[i]);
    var en = minsToTime_(candidates[i] + dur);
    if (!hasOverlap_(items, st, en)) return { startTime: st, endTime: en };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Workspace & User Helpers
// ---------------------------------------------------------------------------
function defaultExtras_() {
  return {
    frozenDates: [],
    customDriveUrl: '',
    mockLogs: [],
    rpSkillLogs: [],
    reasoningSinks: [],
    wrongSnippets: [],
    drillCounters: {},
    essays: [],
    editorials: [],
    translations: [],
    formattingAudits: [],
    judgments: [],
    examForms: [],
    importedSlotSignatures: {},
    savedCaseRoutines: {},
    chronotype: 'early-bird',
    holidayDates: [],
    passageTracker: [],
    legalPhrasebook: [],
    grammarErrorTally: {},
    guessTracker: { right: 0, wrong: 0, correctMark: 1, wrongPenalty: 0.25 },
    pyqMastered: {},
    taperModeOverride: false,
    taperBedtime: '22:30',
    mockTemplateId: 'ssc-steno',
    syllabusProgress: {},
    syllabusCustomTopics: [],
    pomodoroAutoComplete: true,
    goalPlans: [],
    customCases: [],
    showStenoTools: true,
    pyqProgress: {},
    pyqPystProgress: {},
    pyqPystAccuracy: {},
    pyqPyctProgress: {},
    pyqMatrixProgress: {},
    pyqWeeklyLogs: [],
    customPyqShifts: [],
    autoCarryOverdue: true,
    stenoAttendance: [],
    preferredExamShift: 'morning',
    examShiftStart: '09:00',
    examShiftEnd: '11:00',
    dailyStartTimes: {},
    weeklySubjectTargets: {},
  };
}

function emptyWorkspace_() {
  return {
    tasks: [],
    masterSlots: [],
    reflections: [],
    flashcards: [],
    exams: [],
    milestones: [],
    scratchpad: '',
    gkProgress: {},
    activePresetId: null,
    pinnedExamTitle: '',
    extras: defaultExtras_(),
  };
}

function getWorkspace_(userId) {
  var rec = getJsonRecord_(SHEET_WORKSPACES, userId);
  if (!rec || !rec.data) return emptyWorkspace_();
  var ws = rec.data;
  ws.extras = Object.assign(defaultExtras_(), ws.extras || {});
  var arrayExtraKeys = [
    'frozenDates', 'mockLogs', 'rpSkillLogs', 'reasoningSinks', 'wrongSnippets',
    'essays', 'editorials', 'translations', 'formattingAudits', 'judgments',
    'examForms', 'pitmanDrills', 'essayQuotes', 'holidayDates', 'passageTracker',
    'legalPhrasebook', 'syllabusCustomTopics', 'goalPlans', 'customCases',
    'pyqWeeklyLogs', 'customPyqShifts', 'stenoAttendance'
  ];
  for (var ai = 0; ai < arrayExtraKeys.length; ai++) {
    var ak = arrayExtraKeys[ai];
    if (!Array.isArray(ws.extras[ak])) ws.extras[ak] = [];
  }
  if (!Array.isArray(ws.tasks)) ws.tasks = [];
  if (!Array.isArray(ws.masterSlots)) ws.masterSlots = [];
  if (!Array.isArray(ws.reflections)) ws.reflections = [];
  if (!Array.isArray(ws.flashcards)) ws.flashcards = [];
  if (!Array.isArray(ws.exams)) ws.exams = [];
  if (!Array.isArray(ws.milestones)) ws.milestones = [];
  if (!ws.gkProgress || typeof ws.gkProgress !== 'object') ws.gkProgress = {};
  return ws;
}

function saveWorkspace_(userId, ws) {
  upsertJsonRecord_(SHEET_WORKSPACES, userId, ws);
  try {
    syncReadableWorkspace_(userId, ws);
  } catch (e) {
    // non-fatal mirror error
  }
}

function publicUser_(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    targetExam: u.targetExam || 'SSC / Steno / Judiciary & Competitive',
    createdAt: u.createdAt,
  };
}

function findUserByEmail_(email) {
  var target = String(email || '').trim().toLowerCase();
  var all = readAllJsonRows_(SHEET_USERS);
  for (var i = 0; i < all.length; i++) {
    if (String(all[i].data.email || '').toLowerCase() === target) return all[i].data;
  }
  return null;
}

function getAuthedUser_(token) {
  var uid = verifySessionToken_(token);
  if (!uid) return null;
  var rec = getJsonRecord_(SHEET_USERS, uid);
  return rec ? rec.data : null;
}

// ---------------------------------------------------------------------------
// Main Route Dispatcher
// ---------------------------------------------------------------------------
function dispatchRoute_(route, method, query, token, body) {
  // --- Public Auth Routes ---
  if (route === '/api/auth/signup' && method === 'POST') {
    var name = String(body.name || '').trim().slice(0, 80);
    var email = String(body.email || '').trim().toLowerCase().slice(0, 120);
    var password = String(body.password || '');
    var targetExam = String(body.targetExam || 'SSC / Steno / Judiciary & Competitive').trim().slice(0, 120);
    if (!checkRateLimit_('auth:' + email, 25, 15 * 60 * 1000)) {
      return { status: 429, error: 'Too many attempts. Please wait a few minutes.' };
    }
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { status: 400, error: 'Valid name and email are required.' };
    }
    if (password.length < 8) {
      return { status: 400, error: 'Password must be at least 8 characters.' };
    }
    if (findUserByEmail_(email)) {
      return { status: 409, error: 'An account with this email already exists.' };
    }
    var user = {
      id: 'usr_' + randomHex_(8),
      name: name,
      email: email,
      targetExam: targetExam,
      passwordHash: hashPassword_(password),
      createdAt: new Date().toISOString(),
    };
    var initWs = emptyWorkspace_();
    var examLower = targetExam.toLowerCase();
    initWs.extras.mockTemplateId = examLower.indexOf('bank') >= 0
      ? 'banking-pre'
      : examLower.indexOf('upsc') >= 0 || examLower.indexOf('pcs') >= 0
        ? 'upsc-gs'
        : examLower.indexOf('cgl') >= 0 || examLower.indexOf('chsl') >= 0
          ? 'ssc-cgl'
          : 'ssc-steno';
    initWs.extras.showStenoTools = /(steno|shorthand|ahc|dhc|spa|court|judiciary|\bps\b)/.test(examLower);
    upsertJsonRecord_(SHEET_USERS, user.id, user);
    saveWorkspace_(user.id, initWs);
    return { status: 201, token: signSessionToken_(user.id), user: publicUser_(user) };
  }

  if (route === '/api/auth/login' && method === 'POST') {
    var lEmail = String(body.email || '').trim().toLowerCase();
    var lPass = String(body.password || '');
    if (!checkRateLimit_('auth:' + lEmail, 25, 15 * 60 * 1000)) {
      return { status: 429, error: 'Too many login attempts. Please wait 15 minutes.' };
    }
    var found = findUserByEmail_(lEmail);
    if (!found || !verifyPassword_(lPass, found.passwordHash)) {
      return { status: 401, error: 'Invalid email or password.' };
    }
    return { status: 200, token: signSessionToken_(found.id), user: publicUser_(found) };
  }

  if (route === '/api/auth/forgot-password' && method === 'POST') {
    var fEmail = String(body.email || '').trim().toLowerCase();
    if (!checkRateLimit_('reset:' + fEmail, 10, 15 * 60 * 1000)) {
      return { status: 429, error: 'Too many reset requests. Please try later.' };
    }
    var fUser = findUserByEmail_(fEmail);
    if (fUser) {
      var codeSeed = bytesToHex_(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + ':' + Date.now() + ':' + randomHex_(8))
      );
      var codeNum = parseInt(codeSeed.slice(0, 8), 16) % 900000 + 100000;
      var code = String(codeNum);
      upsertJsonRecord_(SHEET_RESETS, fEmail, {
        codeHash: hashPassword_(code),
        expiresAt: Date.now() + 15 * 60 * 1000,
        attempts: 0,
      });
      try {
        MailApp.sendEmail({
          to: fUser.email,
          subject: 'Ranjan Pathshala Study Hub — Password Reset Code',
          body: 'Your 6-digit password reset code is: ' + code + '\n\nThis code expires in 15 minutes.',
        });
      } catch (e) {
        // Mail quota may not be enabled for script owner
      }
    }
    return {
      status: 200,
      ok: true,
      message: 'If an account matches that email, a 6-digit reset code has been sent.',
    };
  }

  if (route === '/api/auth/reset-password' && method === 'POST') {
    var rEmail = String(body.email || '').trim().toLowerCase();
    var rCode = String(body.code || '').trim();
    var rNewPass = String(body.newPassword || '');
    if (!checkRateLimit_('reset-verify:' + rEmail, 15, 15 * 60 * 1000)) {
      return { status: 429, error: 'Too many reset attempts. Please wait 15 minutes.' };
    }
    if (!rEmail || !/^\d{6}$/.test(rCode) || rNewPass.length < 8 || rNewPass.length > 128) {
      return { status: 400, error: 'Email, valid 6-digit reset code, and new password (8–128 chars) are required.' };
    }
    var rRec = getJsonRecord_(SHEET_RESETS, rEmail);
    if (!rRec || rRec.data.expiresAt < Date.now() || Number(rRec.data.attempts || 0) >= 5) {
      if (rRec) deleteJsonRecord_(SHEET_RESETS, rEmail);
      return { status: 400, error: 'Invalid or expired reset code.' };
    }
    var rUser = findUserByEmail_(rEmail);
    if (!rUser || !verifyPassword_(rCode, rRec.data.codeHash)) {
      var nextAttempts = Number(rRec.data.attempts || 0) + 1;
      if (nextAttempts >= 5) {
        deleteJsonRecord_(SHEET_RESETS, rEmail);
      } else {
        upsertJsonRecord_(SHEET_RESETS, rEmail, {
          codeHash: rRec.data.codeHash,
          expiresAt: rRec.data.expiresAt,
          attempts: nextAttempts,
        });
      }
      return { status: 400, error: 'Invalid or expired reset code.' };
    }
    rUser.passwordHash = hashPassword_(rNewPass);
    upsertJsonRecord_(SHEET_USERS, rUser.id, rUser);
    deleteJsonRecord_(SHEET_RESETS, rEmail);
    return { status: 200, ok: true, message: 'Password updated. You can log in now.' };
  }

  if (route === '/api/auth/me' && method === 'GET') {
    var me = getAuthedUser_(token);
    return { status: 200, authenticated: Boolean(me), user: me ? publicUser_(me) : null };
  }

  if (route === '/api/auth/logout' && method === 'POST') {
    return { status: 200, ok: true };
  }

  // Public read-only shared routine preview
  var shareGetMatch = route.match(/^\/api\/routine\/share\/([A-Za-z0-9_-]+)$/);
  if (shareGetMatch && method === 'GET') {
    var codeKey = shareGetMatch[1].toUpperCase();
    var shRec = getJsonRecord_(SHEET_SHARES, codeKey);
    if (!shRec) return { status: 404, error: 'Shared routine code not found.' };
    return { status: 200, bundle: shRec.data };
  }

  // --- All Protected Routes Require Auth ---
  var authed = getAuthedUser_(token);
  if (!authed) return { status: 401, error: 'Please log in to continue.' };

  if (route.indexOf('/api/groups') === 0) {
    return handleGroupRoutes_(route, method, query, authed, body);
  }
  return handleWorkspaceRoutes_(route, method, query, authed, body);
}

// ---------------------------------------------------------------------------
// Workspace, Routine Cases, Goal Auto-Fit & Tools Routes
// ---------------------------------------------------------------------------
function handleWorkspaceRoutes_(route, method, query, user, body) {
  var ws = getWorkspace_(user.id);
  var m;

  if (route === '/api/workspace' && method === 'GET') {
    return Object.assign({ status: 200 }, ws);
  }

  if (route === '/api/workspace/extras' && method === 'PUT') {
    var patch = sanitizeExtrasPatch_(body.extras);
    var patchKeys = Object.keys(patch);
    for (var pi = 0; pi < patchKeys.length; pi++) {
      var pk = patchKeys[pi];
      ws.extras[pk] = patch[pk];
    }
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  if (route === '/api/workspace/import' && method === 'POST') {
    var incoming = body.workspace || {};
    if (!Array.isArray(incoming.tasks)) return { status: 400, error: 'Invalid backup payload.' };
    ws.tasks = incoming.tasks.slice(0, 1500).filter(function (t) { return t && typeof t === 'object'; }).map(function (t) {
      return Object.assign({}, t, {
        refLink: t.refLink ? sanitizeUrl_(t.refLink) : '',
      });
    });
    ws.masterSlots = Array.isArray(incoming.masterSlots)
      ? incoming.masterSlots.slice(0, 300).filter(function (s) { return s && typeof s === 'object'; })
      : ws.masterSlots;
    ws.reflections = Array.isArray(incoming.reflections)
      ? incoming.reflections.slice(0, 500).filter(function (r) { return r && typeof r === 'object'; })
      : ws.reflections;
    ws.flashcards = Array.isArray(incoming.flashcards)
      ? incoming.flashcards.slice(0, 1000).filter(function (f) { return f && typeof f === 'object'; })
      : ws.flashcards;
    ws.exams = Array.isArray(incoming.exams)
      ? incoming.exams.slice(0, 100).filter(function (e) { return e && typeof e === 'object'; })
      : ws.exams;
    ws.milestones = Array.isArray(incoming.milestones)
      ? incoming.milestones.slice(0, 200).filter(function (m) { return m && typeof m === 'object'; })
      : ws.milestones;
    if (typeof incoming.scratchpad === 'string') ws.scratchpad = incoming.scratchpad.slice(0, 12000);
    if (incoming.gkProgress && typeof incoming.gkProgress === 'object' && !Array.isArray(incoming.gkProgress)) {
      var safeGk = {};
      Object.keys(incoming.gkProgress).forEach(function (gkKey) {
        var gkDay = Number(gkKey);
        if (isFinite(gkDay) && Math.floor(gkDay) === gkDay && gkDay >= 1 && gkDay <= 30) {
          var gkVal = incoming.gkProgress[gkKey];
          if (gkVal && typeof gkVal === 'object') {
            safeGk[gkDay] = { done: Boolean(gkVal.done), revised: Boolean(gkVal.revised) };
          }
        }
      });
      ws.gkProgress = safeGk;
    }
    if (incoming.extras && typeof incoming.extras === 'object' && !Array.isArray(incoming.extras)) {
      ws.extras = Object.assign(defaultExtras_(), sanitizeExtrasPatch_(incoming.extras));
    }
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  // --- Tasks CRUD ---
  if (route === '/api/tasks' && method === 'POST') {
    var tDate = validDate_(body.date);
    var taskName = String(body.taskName || '').trim().slice(0, 220);
    if (!taskName) return { status: 400, error: 'Task name is required.' };
    var dayTasks = ws.tasks.filter(function (t) { return t.date === tDate; });
    var st = cleanTime_(body.startTime || '09:00');
    var en = cleanTime_(body.endTime || '10:00');
    if (body.autoSlot || hasOverlap_(dayTasks, st, en)) {
      var dur = Math.max(15, timeToMins_(en) - timeToMins_(st));
      var foundSlot = findNextFreeSlot_(dayTasks, dur, st);
      if (!foundSlot) return { status: 409, error: 'No free slot available on ' + tDate };
      st = foundSlot.startTime;
      en = foundSlot.endTime;
    }
    var rawLink = body.linkedTracker;
    var validKinds = ['pyq-shift', 'pyq-pyct', 'pyq-pyst', 'gk-day', 'syllabus'];
    var validSections = ['english', 'reasoning', 'ga', 'full'];
    var validMultiSections = ['english', 'reasoning', 'ga'];
    var safeSections = [];
    if (rawLink && Array.isArray(rawLink.sections)) {
      for (var si = 0; si < rawLink.sections.length; si++) {
        var secVal = String(rawLink.sections[si] || '').trim();
        if (validMultiSections.indexOf(secVal) >= 0 && safeSections.indexOf(secVal) < 0) {
          safeSections.push(secVal);
        }
      }
    }
    var safeLinked =
      rawLink &&
      typeof rawLink === 'object' &&
      validKinds.indexOf(String(rawLink.kind)) >= 0 &&
      String(rawLink.id || '').trim()
        ? {
            kind: String(rawLink.kind),
            id: String(rawLink.id).trim().slice(0, 100),
            section: validSections.indexOf(String(rawLink.section)) >= 0 ? String(rawLink.section) : undefined,
            sections: safeSections.length > 0 ? safeSections : undefined,
            label: rawLink.label ? String(rawLink.label).trim().slice(0, 120) : undefined,
          }
        : undefined;
    var newTask = {
      id: 'tsk_' + randomHex_(6),
      date: tDate,
      startTime: st,
      endTime: en,
      subject: String(body.subject || 'General').trim().slice(0, 80),
      taskName: taskName,
      status: body.status === 'Completed' || body.status === 'In Progress' ? body.status : 'Pending',
      notes: String(body.notes || '').trim().slice(0, 1000),
      priority: /^(Q1|Q2|Q3|Q4)$/.test(String(body.priority)) ? String(body.priority) : 'Q2',
      refLink: sanitizeUrl_(body.refLink),
      linkedTracker: safeLinked,
    };
    ws.tasks.push(newTask);
    saveWorkspace_(user.id, ws);
    return { status: 201, task: newTask, workspace: ws };
  }

  if (route === '/api/tasks/carry-unfinished' && method === 'POST') {
    var includeAllPrev = Boolean(body.includeAllPrevious);
    var srcD = includeAllPrev ? '' : validDate_(body.sourceDate);
    var tgtD = validDate_(body.targetDate);
    var prefSt = body.preferredStart ? cleanTime_(body.preferredStart) : '';
    var unfinished = ws.tasks
      .filter(function (t) {
        if (t.status === 'Completed') return false;
        if (includeAllPrev) {
          return /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) && t.date < tgtD;
        }
        return t.date === srcD;
      })
      .sort(function (a, b) {
        return String(a.date).localeCompare(String(b.date)) || (timeToMins_(a.startTime) - timeToMins_(b.startTime));
      });
    var movedN = 0;
    var fromMap = {};
    for (var ci = 0; ci < unfinished.length; ci++) {
      var ut = unfinished[ci];
      var origD = ut.date;
      var durC = Math.max(15, timeToMins_(ut.endTime) - timeToMins_(ut.startTime));
      var occC = ws.tasks.filter(function (t) { return t.date === tgtD && t.id !== ut.id; });
      var freeC = findNextFreeSlot_(occC, durC, prefSt || ut.startTime);
      if (freeC) {
        ut.date = tgtD;
        ut.startTime = freeC.startTime;
        ut.endTime = freeC.endTime;
        var noteStr = String(ut.notes || '');
        if (noteStr.indexOf('[Carried from') === -1) {
          var tagStr = '[Carried from ' + origD + ']';
          ut.notes = noteStr ? (noteStr + ' · ' + tagStr) : tagStr;
        }
        fromMap[origD] = true;
        movedN++;
      }
    }
    var fromList = Object.keys(fromMap).sort();
    if (movedN > 0) saveWorkspace_(user.id, ws);
    return {
      status: 200,
      movedCount: movedN,
      fromDates: fromList,
      targetDate: tgtD,
      summary: movedN === 0
        ? (includeAllPrev ? 'No unfinished previous-day tasks before ' + tgtD + '.' : 'No unfinished tasks found on ' + srcD + '.')
        : 'Shifted ' + movedN + ' unfinished task(s) from ' + (fromList.length === 1 ? fromList[0] : fromList.length + ' previous days') + ' to ' + tgtD + '.',
      workspace: ws,
    };
  }

  if (route === '/api/tasks/swap-order' && method === 'POST') {
    var srcIdx = ws.tasks.findIndex(function (t) { return t.id === body.sourceId; });
    var dstIdx = ws.tasks.findIndex(function (t) { return t.id === body.targetId; });
    if (srcIdx >= 0 && dstIdx >= 0 && ws.tasks[srcIdx].date === ws.tasks[dstIdx].date) {
      var sStart = ws.tasks[srcIdx].startTime;
      var sEnd = ws.tasks[srcIdx].endTime;
      ws.tasks[srcIdx].startTime = ws.tasks[dstIdx].startTime;
      ws.tasks[srcIdx].endTime = ws.tasks[dstIdx].endTime;
      ws.tasks[dstIdx].startTime = sStart;
      ws.tasks[dstIdx].endTime = sEnd;
      saveWorkspace_(user.id, ws);
    }
    return { status: 200, workspace: ws };
  }

  if (route === '/api/tasks/adjust-day' && method === 'POST') {
    var srcDate = validDate_(body.sourceDate);
    var mode = String(body.mode || 'move-pending-next-day');
    var targetDate = addDaysISO_(srcDate, 1);
    var movedCount = 0;
    var pending = ws.tasks.filter(function (t) { return t.date === srcDate && t.status !== 'Completed'; });
    if (mode === 'shift-later-today') {
      var rawOff = Number(body.offsetMins);
      var off = Math.max(15, Math.min(360, isFinite(rawOff) ? Math.round(rawOff) : 60));
      for (var s = 0; s < pending.length; s++) {
        var curDur = Math.max(15, timeToMins_(pending[s].endTime) - timeToMins_(pending[s].startTime));
        var maxStart = Math.max(0, 23 * 60 + 55 - curDur);
        var nextStart = Math.min(maxStart, timeToMins_(pending[s].startTime) + off);
        pending[s].startTime = minsToTime_(nextStart);
        pending[s].endTime = minsToTime_(Math.min(23 * 60 + 55, nextStart + curDur));
        movedCount++;
      }
      targetDate = srcDate;
    } else {
      for (var p = 0; p < pending.length; p++) {
        var durM = Math.max(15, timeToMins_(pending[p].endTime) - timeToMins_(pending[p].startTime));
        var occ = ws.tasks.filter(function (t) { return t.date === targetDate; });
        var slot = findNextFreeSlot_(occ, durM, pending[p].startTime);
        if (slot) {
          pending[p].date = targetDate;
          pending[p].startTime = slot.startTime;
          pending[p].endTime = slot.endTime;
          movedCount++;
        }
      }
      if (body.autoFreezeDate && ws.extras.frozenDates.indexOf(srcDate) < 0) {
        ws.extras.frozenDates.push(srcDate);
      }
    }
    saveWorkspace_(user.id, ws);
    return {
      status: 200,
      movedCount: movedCount,
      targetDate: targetDate,
      summary: 'Adjusted ' + movedCount + ' pending tasks.',
      canUndo: false,
      workspace: ws,
    };
  }

  if (route === '/api/tasks/emergency-mode' && method === 'POST') {
    var eDate = validDate_(body.sourceDate);
    var nextDay = addDaysISO_(eDate, 1);
    var dayPending = ws.tasks.filter(function (t) { return t.date === eDate && t.status !== 'Completed'; });
    var kept = 0;
    var deferred = 0;
    var keptMins = 0;
    for (var ei = 0; ei < dayPending.length; ei++) {
      var tk = dayPending[ei];
      var dMin = Math.max(15, timeToMins_(tk.endTime) - timeToMins_(tk.startTime));
      if (tk.priority === 'Q1' && keptMins + dMin <= 180) {
        keptMins += dMin;
        kept++;
      } else if (body.moveDeferredToNextDay !== false) {
        var nextOcc = ws.tasks.filter(function (t) { return t.date === nextDay; });
        var free = findNextFreeSlot_(nextOcc, dMin, tk.startTime);
        if (free) {
          tk.date = nextDay;
          tk.startTime = free.startTime;
          tk.endTime = free.endTime;
          deferred++;
        }
      }
    }
    saveWorkspace_(user.id, ws);
    return {
      status: 200,
      keptEssentialCount: kept,
      deferredCount: deferred,
      summary: 'Kept ' + kept + ' essential tasks (<=3h) and deferred ' + deferred + ' to ' + nextDay + '.',
      workspace: ws,
    };
  }

  if (route === '/api/tasks/undo-shift' && method === 'POST') {
    return { status: 200, summary: 'Workspace synced.', workspace: ws };
  }

  // --- Universal Goal Range Auto-Fit (Single & Multi-Subject Batch) ---
  if (route === '/api/tasks/goal-range' && method === 'POST') {
    var singleOut = scheduleGoalPlan_(ws, body);
    if (singleOut.error) return { status: 400, error: singleOut.error };
    saveWorkspace_(user.id, ws);
    return {
      status: 201,
      plan: singleOut.plan,
      addedCount: singleOut.addedCount,
      endDate: singleOut.endDate,
      summary: singleOut.summary,
      workspace: ws,
    };
  }

  if (route === '/api/tasks/goal-range/batch' && method === 'POST') {
    var goals = Array.isArray(body.goals) ? body.goals.slice(0, 10) : [];
    if (goals.length === 0) return { status: 400, error: 'Add at least 1 goal.' };
    var plans = [];
    var totalAdded = 0;
    for (var gi = 0; gi < goals.length; gi++) {
      var res = scheduleGoalPlan_(ws, goals[gi]);
      if (res.error) return { status: 400, error: res.error };
      plans.push(res.plan);
      totalAdded += res.addedCount;
    }
    saveWorkspace_(user.id, ws);
    return {
      status: 201,
      plans: plans,
      addedCount: totalAdded,
      summary: 'Auto-fitted ' + plans.length + ' subject goals (' + totalAdded + ' conflict-free slots).',
      workspace: ws,
    };
  }

  m = route.match(/^\/api\/tasks\/goal-range\/([^/]+)\/rebalance$/);
  if (m && method === 'POST') {
    var planId = decodeURIComponent(m[1]);
    var fromDate = validDate_(body.fromDate);
    var plan = (ws.extras.goalPlans || []).find(function (p) { return p.id === planId; });
    if (!plan) return { status: 404, error: 'Goal plan not found.' };
    var reb = rebalanceGoalPlanInSlot_(ws, plan, fromDate);
    saveWorkspace_(user.id, ws);
    return {
      status: 200,
      rebalancedCount: reb.rebalancedCount,
      endDate: reb.endDate,
      summary: 'Rebalanced ' + reb.rebalancedCount + ' pending batch(es) starting ' + fromDate + '.',
      workspace: ws,
    };
  }

  m = route.match(/^\/api\/tasks\/goal-range\/([^/]+)$/);
  if (m && method === 'DELETE') {
    var delPlanId = decodeURIComponent(m[1]);
    ws.extras.goalPlans = (ws.extras.goalPlans || []).filter(function (p) { return p.id !== delPlanId; });
    if (query.removePending !== 'false') {
      detachGoalPlanInSlot_(ws, delPlanId, true);
    }
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  m = route.match(/^\/api\/tasks\/([^/]+)\/smart-push$/);
  if (m && method === 'POST') {
    var spTask = ws.tasks.find(function (t) { return t.id === m[1]; });
    if (!spTask) return { status: 404, error: 'Task not found.' };
    var pushDate = validDate_(body.targetDate || addDaysISO_(spTask.date, 1));
    var spDur = Math.max(15, timeToMins_(spTask.endTime) - timeToMins_(spTask.startTime));
    var spOcc = ws.tasks.filter(function (t) { return t.date === pushDate && t.id !== spTask.id; });
    var spFree = findNextFreeSlot_(spOcc, spDur, spTask.startTime);
    if (!spFree) return { status: 409, error: 'No free slot on ' + pushDate };
    spTask.date = pushDate;
    spTask.startTime = spFree.startTime;
    spTask.endTime = spFree.endTime;
    saveWorkspace_(user.id, ws);
    return { status: 200, task: spTask, workspace: ws };
  }

  m = route.match(/^\/api\/tasks\/([^/]+)\/adjust$/);
  if (m && method === 'POST') {
    var adjTask = ws.tasks.find(function (t) { return t.id === m[1]; });
    if (!adjTask) return { status: 404, error: 'Task not found.' };
    var adjDur = Math.max(15, timeToMins_(adjTask.endTime) - timeToMins_(adjTask.startTime));
    var adjDate = body.mode === 'next-day' ? addDaysISO_(adjTask.date, 1) : validDate_(body.targetDate || adjTask.date);
    var prefS = body.mode === 'later-today'
      ? minsToTime_(timeToMins_(adjTask.startTime) + (Number(body.offsetMins) || 60))
      : cleanTime_(body.targetStart || adjTask.startTime);
    var adjOcc = ws.tasks.filter(function (t) { return t.date === adjDate && t.id !== adjTask.id; });
    var adjFree = findNextFreeSlot_(adjOcc, adjDur, prefS);
    if (!adjFree) return { status: 409, error: 'No free slot available.' };
    adjTask.date = adjDate;
    adjTask.startTime = adjFree.startTime;
    adjTask.endTime = adjFree.endTime;
    saveWorkspace_(user.id, ws);
    return { status: 200, task: adjTask, summary: 'Rescheduled to ' + adjDate + ' ' + adjFree.startTime, workspace: ws };
  }

  m = route.match(/^\/api\/tasks\/([^/]+)$/);
  if (m && method === 'PATCH') {
    var ut = ws.tasks.find(function (t) { return t.id === m[1]; });
    if (!ut) return { status: 404, error: 'Task not found.' };
    if (body.taskName !== undefined) {
      var nextName = String(body.taskName).trim().slice(0, 220);
      if (nextName) ut.taskName = nextName;
    }
    if (body.subject !== undefined) {
      var nextSubj = String(body.subject).trim().slice(0, 80);
      if (nextSubj) ut.subject = nextSubj;
    }
    if (body.status !== undefined && /^(Pending|In Progress|Completed)$/.test(String(body.status))) {
      ut.status = body.status;
    }
    if (body.notes !== undefined) ut.notes = String(body.notes).trim().slice(0, 1000);
    if (body.priority !== undefined && /^(Q1|Q2|Q3|Q4)$/.test(String(body.priority))) {
      ut.priority = body.priority;
    }
    if (body.date !== undefined) ut.date = validDate_(body.date);
    if (body.startTime !== undefined || body.endTime !== undefined) {
      var nextStart = body.startTime !== undefined ? cleanTime_(body.startTime) : ut.startTime;
      var nextEnd = body.endTime !== undefined ? cleanTime_(body.endTime) : ut.endTime;
      if (timeToMins_(nextEnd) <= timeToMins_(nextStart)) {
        return { status: 400, error: 'End time must be after start time.' };
      }
      ut.startTime = nextStart;
      ut.endTime = nextEnd;
    }
    if (body.refLink !== undefined) {
      var rawRef = String(body.refLink).trim();
      var safeRef = rawRef ? sanitizeUrl_(rawRef) : '';
      if (rawRef && !safeRef) {
        return { status: 400, error: 'Invalid reference link protocol.' };
      }
      ut.refLink = safeRef;
    }
    saveWorkspace_(user.id, ws);
    return { status: 200, task: ut, workspace: ws };
  }
  if (m && method === 'DELETE') {
    ws.tasks = ws.tasks.filter(function (t) { return t.id !== m[1]; });
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  // --- Routine Cases, Master Slots & Presets ---
  if (route === '/api/routine/cases' && method === 'POST') {
    var cTitle = String(body.title || '').trim().slice(0, 120);
    if (!cTitle) return { status: 400, error: 'Case title is required.' };
    var existingCases = ws.extras.customCases || [];
    if (existingCases.length >= 20) return { status: 400, error: 'Maximum 20 custom cases reached.' };
    var maxNum = 4;
    for (var ci = 0; ci < existingCases.length; ci++) {
      if (existingCases[ci].caseNumber > maxNum) maxNum = existingCases[ci].caseNumber;
    }
    var rows = Array.isArray(body.rows) && body.rows.length > 0 ? body.rows : null;
    if (!rows && body.cloneFromCaseId) {
      var allC = BUILTIN_PRESETS.concat(existingCases);
      var srcC = allC.find(function (c) { return c.id === body.cloneFromCaseId; });
      if (srcC) rows = JSON.parse(JSON.stringify(srcC.rows));
    }
    if (!rows && body.fromCurrentRoutine && ws.masterSlots.length > 0) {
      rows = ws.masterSlots.filter(function (s) { return s.dayOfWeek === 'Monday'; }).map(function (s) {
        return {
          startTime: s.startTime,
          endTime: s.endTime,
          displaySlot: s.startTime + ' - ' + s.endTime,
          weekdaySubject: s.subject,
          weekdayTask: s.defaultTask || s.subject,
          saturdaySubject: s.subject,
          saturdayTask: 'Weekly Revision: ' + s.subject,
          sundaySubject: 'Rest',
          sundayTask: 'Holiday / Rest',
          priority: s.priority || 'Q1',
        };
      });
    }
    if (!rows || rows.length === 0) {
      rows = [
        {
          startTime: '06:30',
          endTime: '08:00',
          displaySlot: '06:30 AM - 08:00 AM',
          weekdaySubject: 'English',
          weekdayTask: 'Vocab (Synonyms / Idioms / OWS) + Grammar Drill',
          saturdaySubject: 'English',
          saturdayTask: 'Weekly English Revision & Mock',
          sundaySubject: 'Rest',
          sundayTask: 'Holiday / Rest',
          priority: 'Q1',
        },
        {
          startTime: '09:00',
          endTime: '11:00',
          displaySlot: '09:00 AM - 11:00 AM',
          weekdaySubject: 'Reasoning',
          weekdayTask: 'Topic-Wise PYQs + 50-Q Speed Set',
          saturdaySubject: 'Reasoning',
          saturdayTask: 'Sectional Reasoning Speed Test',
          sundaySubject: 'Rest',
          sundayTask: 'Holiday / Rest',
          priority: 'Q1',
        },
        {
          startTime: '12:00',
          endTime: '13:30',
          displaySlot: '12:00 PM - 01:30 PM',
          weekdaySubject: 'GK & GS',
          weekdayTask: 'Static GK + Core GS + Current Affairs',
          saturdaySubject: 'GK & GS',
          saturdayTask: 'Weekly GK Checklist Revision',
          sundaySubject: 'Rest',
          sundayTask: 'Holiday / Rest',
          priority: 'Q2',
        },
      ];
    }
    var customCase = {
      id: 'case-custom-' + randomHex_(4),
      caseNumber: maxNum + 1,
      shortTitle: String(body.shortTitle || cTitle).trim().slice(0, 40),
      title: cTitle,
      targetSummary: String(body.targetSummary || 'Custom user-defined study case routine').trim().slice(0, 220),
      accentHex: /^#[0-9a-fA-F]{6}$/.test(String(body.accentHex || '')) ? body.accentHex : '#4338ca',
      tips: [
        {
          title: 'Custom Case Workflow',
          detail: 'Edit slots anytime in Master Routine—changes auto-save to this case when you switch.',
        },
      ],
      rows: rows.slice(0, 20),
      isCustom: true,
    };
    ws.extras.customCases = existingCases.concat([customCase]);
    saveWorkspace_(user.id, ws);
    return { status: 201, customCase: customCase, workspace: ws };
  }

  m = route.match(/^\/api\/routine\/cases\/([^/]+)$/);
  if (m && method === 'DELETE') {
    var delCaseId = decodeURIComponent(m[1]);
    ws.extras.customCases = (ws.extras.customCases || []).filter(function (c) { return c.id !== delCaseId; });
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  if (route === '/api/routine/slots' && method === 'POST') {
    var newSlot = {
      id: 'ms_' + randomHex_(5),
      dayOfWeek: DAYS_OF_WEEK.indexOf(body.dayOfWeek) >= 0 ? body.dayOfWeek : 'Monday',
      startTime: cleanTime_(body.startTime || '09:00'),
      endTime: cleanTime_(body.endTime || '10:00'),
      subject: String(body.subject || 'General').trim().slice(0, 80),
      defaultTask: String(body.defaultTask || body.subject || 'Study').trim().slice(0, 200),
      priority: /^(Q1|Q2|Q3|Q4)$/.test(String(body.priority)) ? String(body.priority) : 'Q2',
    };
    ws.masterSlots.push(newSlot);
    saveWorkspace_(user.id, ws);
    return { status: 201, slot: newSlot, workspace: ws };
  }

  m = route.match(/^\/api\/routine\/slots\/([^/]+)$/);
  if (m && method === 'DELETE') {
    ws.masterSlots = ws.masterSlots.filter(function (s) { return s.id !== m[1]; });
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  if (route === '/api/routine/apply-preset' && method === 'POST') {
    var caseId = resolveCaseId_(body.caseId);
    var applyDate = validDate_(body.date);
    var includeBreaks = Boolean(body.includeBreaks);
    var defaultExpanded = expandPreset_(caseId, includeBreaks, ws.extras.customCases || []);
    if (defaultExpanded.length === 0) {
      return { status: 400, error: 'Unknown routine preset case.' };
    }
    if (ws.activePresetId && ws.masterSlots.length > 0) {
      ws.extras.savedCaseRoutines[ws.activePresetId] = ws.masterSlots;
    }
    var restored = false;
    var slots;
    if (!body.resetToDefault && ws.extras.savedCaseRoutines[caseId] && ws.extras.savedCaseRoutines[caseId].length > 0) {
      slots = ws.extras.savedCaseRoutines[caseId];
      restored = true;
    } else {
      slots = defaultExpanded;
    }
    ws.masterSlots = slots;
    ws.activePresetId = caseId;
    var preserved = 0;
    var keptTasks = [];
    for (var ti = 0; ti < ws.tasks.length; ti++) {
      if (ws.tasks[ti].date === applyDate && ws.tasks[ti].status !== 'Completed' && !ws.tasks[ti].goalPlanId) {
        continue;
      }
      if (ws.tasks[ti].date === applyDate && ws.tasks[ti].status === 'Completed') preserved++;
      keptTasks.push(ws.tasks[ti]);
    }
    ws.tasks = keptTasks;
    var todayDay = dayNameFromISO_(applyDate);
    var todaySlots = slots.filter(function (s) { return s.dayOfWeek === todayDay; });
    for (var si = 0; si < todaySlots.length; si++) {
      var sl = todaySlots[si];
      var dayNow = ws.tasks.filter(function (t) { return t.date === applyDate; });
      if (!hasOverlap_(dayNow, sl.startTime, sl.endTime)) {
        ws.tasks.push({
          id: 'tsk_' + randomHex_(6),
          date: applyDate,
          startTime: sl.startTime,
          endTime: sl.endTime,
          subject: sl.subject,
          taskName: sl.defaultTask || sl.subject,
          status: 'Pending',
          notes: '',
          priority: sl.priority || 'Q2',
          refLink: '',
          sourcePreset: caseId,
        });
      }
    }
    saveWorkspace_(user.id, ws);
    return {
      status: 200,
      workspace: ws,
      appliedSlots: slots.length,
      preservedCompletedToday: preserved,
      restoredSavedRoutine: restored,
    };
  }

  if (route === '/api/routine/generate-day' && method === 'POST') {
    var gDate = validDate_(body.date);
    var gDay = dayNameFromISO_(gDate);
    var gSlots = ws.masterSlots.filter(function (s) { return s.dayOfWeek === gDay; });
    var added = 0;
    for (var gi2 = 0; gi2 < gSlots.length; gi2++) {
      var curDayTasks = ws.tasks.filter(function (t) { return t.date === gDate; });
      if (!hasOverlap_(curDayTasks, gSlots[gi2].startTime, gSlots[gi2].endTime)) {
        ws.tasks.push({
          id: 'tsk_' + randomHex_(6),
          date: gDate,
          startTime: gSlots[gi2].startTime,
          endTime: gSlots[gi2].endTime,
          subject: gSlots[gi2].subject,
          taskName: gSlots[gi2].defaultTask || gSlots[gi2].subject,
          status: 'Pending',
          notes: '',
          priority: gSlots[gi2].priority || 'Q2',
          refLink: '',
        });
        added++;
      }
    }
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws, added: added };
  }

  if (route === '/api/routine/flip-chronotype' && method === 'POST') {
    var nextMode = body.mode === 'night-owl' ? 'night-owl' : 'early-bird';
    var prevMode = ws.extras.chronotype || 'early-bird';
    if (nextMode !== prevMode) {
      var shift = nextMode === 'night-owl' ? 180 : -180;
      ws.masterSlots = ws.masterSlots.map(function (s) {
        var stM = Math.max(330, Math.min(23 * 60, timeToMins_(s.startTime) + shift));
        var durS = Math.max(15, timeToMins_(s.endTime) - timeToMins_(s.startTime));
        return Object.assign({}, s, {
          startTime: minsToTime_(stM),
          endTime: minsToTime_(Math.min(23 * 60 + 45, stM + durS)),
        });
      });
      ws.extras.chronotype = nextMode;
      saveWorkspace_(user.id, ws);
    }
    return { status: 200, mode: nextMode, summary: 'Switched routine to ' + nextMode + '.', workspace: ws };
  }

  if (route === '/api/routine/redistribute-holiday' && method === 'POST') {
    var hDate = validDate_(body.date);
    var hTasks = ws.tasks.filter(function (t) { return t.date === hDate && t.status !== 'Completed'; });
    var movedH = 0;
    for (var hi = 0; hi < hTasks.length; hi++) {
      var targetH = addDaysISO_(hDate, (hi % 3) + 1);
      var durH = Math.max(15, timeToMins_(hTasks[hi].endTime) - timeToMins_(hTasks[hi].startTime));
      var occH = ws.tasks.filter(function (t) { return t.date === targetH; });
      var freeH = findNextFreeSlot_(occH, durH, hTasks[hi].startTime);
      if (freeH) {
        hTasks[hi].date = targetH;
        hTasks[hi].startTime = freeH.startTime;
        hTasks[hi].endTime = freeH.endTime;
        movedH++;
      }
    }
    saveWorkspace_(user.id, ws);
    return { status: 200, moved: movedH, summary: 'Redistributed ' + movedH + ' tasks across upcoming days.', workspace: ws };
  }

  // --- Shared Routine Links ---
  if (route === '/api/routine/share' && method === 'POST') {
    var sCode = ws.extras.sharedRoutineCode || randomHex_(4).toUpperCase();
    var bundle = {
      code: sCode,
      title: String(body.title || user.name + "'s Study Routine").trim().slice(0, 100),
      ownerName: user.name,
      targetExam: user.targetExam || 'Competitive Exam',
      slots: ws.masterSlots.slice(0, 120),
      createdAt: new Date().toISOString(),
    };
    upsertJsonRecord_(SHEET_SHARES, sCode, bundle);
    ws.extras.sharedRoutineCode = sCode;
    saveWorkspace_(user.id, ws);
    return { status: 201, shareCode: sCode, bundle: bundle, workspace: ws };
  }

  m = route.match(/^\/api\/routine\/import-share\/([A-Za-z0-9_-]+)$/);
  if (m && method === 'POST') {
    var impCode = m[1].toUpperCase();
    var shB = getJsonRecord_(SHEET_SHARES, impCode);
    if (!shB) return { status: 404, error: 'Shared routine not found.' };
    var impSlots = (shB.data.slots || []).map(function (s) {
      return Object.assign({}, s, {
        id: 'ms_' + randomHex_(5),
        startTime: cleanTime_(s.startTime || '09:00'),
        endTime: cleanTime_(s.endTime || '10:00'),
      });
    });
    ws.masterSlots = impSlots;
    ws.activePresetId = null;
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws, importedCount: impSlots.length };
  }

  // --- Reflections, Flashcards, Exams, Milestones, Scratchpad, GK ---
  if (route === '/api/reflections' && method === 'PUT') {
    var refDate = validDate_(body.date);
    var parsedSleep;
    if (body.sleepHours !== undefined && body.sleepHours !== '' && body.sleepHours !== null) {
      var sleepNum = Number(body.sleepHours);
      if (isFinite(sleepNum)) {
        parsedSleep = Math.max(0, Math.min(24, sleepNum));
      }
    }
    var validEnergy = /^(Low|Med|High)$/.test(String(body.energy || '')) ? String(body.energy) : undefined;
    ws.reflections = ws.reflections.filter(function (r) { return r.date !== refDate; });
    ws.reflections.push({
      date: refDate,
      score: String(body.score || '').slice(0, 10),
      journal: String(body.journal || '').slice(0, 3000),
      sleepHours: parsedSleep,
      energy: validEnergy,
    });
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  if (route === '/api/flashcards' && method === 'POST') {
    var qText = String(body.question || '').trim().slice(0, 600);
    var aText = String(body.answer || '').trim().slice(0, 1200);
    if (!qText || !aText) return { status: 400, error: 'Question and answer are required.' };
    ws.flashcards.push({
      id: 'fc_' + randomHex_(5),
      question: qText,
      answer: aText,
      subject: String(body.subject || 'General').trim().slice(0, 80),
      intervalDays: 1,
      easeFactor: 2.5,
      repetitions: 0,
      nextReviewDate: todayISO_(),
    });
    saveWorkspace_(user.id, ws);
    return { status: 201, workspace: ws };
  }

  if (route === '/api/flashcards/bulk' && method === 'POST') {
    var cards = Array.isArray(body.cards) ? body.cards.slice(0, 200) : [];
    var addedFc = 0;
    for (var fi = 0; fi < cards.length; fi++) {
      var fq = String(cards[fi].question || '').trim().slice(0, 600);
      var fa = String(cards[fi].answer || '').trim().slice(0, 1200);
      if (fq && fa) {
        ws.flashcards.push({
          id: 'fc_' + randomHex_(5),
          question: fq,
          answer: fa,
          subject: String(cards[fi].subject || 'General').trim().slice(0, 80),
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextReviewDate: todayISO_(),
        });
        addedFc++;
      }
    }
    saveWorkspace_(user.id, ws);
    return { status: 201, workspace: ws, added: addedFc };
  }

  m = route.match(/^\/api\/flashcards\/([^/]+)\/review$/);
  if (m && method === 'PATCH') {
    var fc = ws.flashcards.find(function (c) { return c.id === m[1]; });
    if (!fc) return { status: 404, error: 'Flashcard not found.' };
    var rawQ = Number(body.quality);
    var quality = (rawQ === 0 || rawQ === 2 || rawQ === 4 || rawQ === 5) ? rawQ : 4;
    var reps = Number(fc.repetitions || 0);
    var interval = Number(fc.intervalDays || 1);
    var ef = Number(fc.easeFactor || 2.5);
    if (!isFinite(reps) || reps < 0) reps = 0;
    if (!isFinite(interval) || interval < 1) interval = 1;
    if (!isFinite(ef) || ef < 1.3) ef = 2.5;
    if (quality < 3) {
      reps = 0;
      interval = 1;
    } else {
      reps += 1;
      interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.round(interval * ef);
    }
    ef = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    var nextRev = addDaysISO_(validDate_(body.todayDate), interval);
    fc.repetitions = reps;
    fc.intervalDays = interval;
    fc.easeFactor = Math.round(ef * 100) / 100;
    fc.nextReviewDate = nextRev;
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws, nextReviewDate: nextRev, intervalDays: interval };
  }

  m = route.match(/^\/api\/flashcards\/([^/]+)$/);
  if (m && method === 'DELETE') {
    ws.flashcards = ws.flashcards.filter(function (c) { return c.id !== m[1]; });
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  if (route === '/api/exams' && method === 'POST') {
    var exTitle = String(body.title || '').trim().slice(0, 120);
    if (!exTitle) return { status: 400, error: 'Exam title is required.' };
    ws.exams.push({ id: 'ex_' + randomHex_(5), title: exTitle, date: validDate_(body.date) });
    if (!ws.pinnedExamTitle) ws.pinnedExamTitle = exTitle;
    saveWorkspace_(user.id, ws);
    return { status: 201, workspace: ws };
  }

  if (route === '/api/exams/pin/select' && method === 'PUT') {
    ws.pinnedExamTitle = String(body.title || '').trim().slice(0, 120);
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  m = route.match(/^\/api\/exams\/([^/]+)$/);
  if (m && method === 'PUT') {
    var ex = ws.exams.find(function (x) { return x.id === m[1]; });
    if (!ex) return { status: 404, error: 'Exam not found.' };
    var oldExTitle = ex.title;
    if (body.title !== undefined) {
      var trimmedExTitle = String(body.title).trim().slice(0, 120);
      if (trimmedExTitle) ex.title = trimmedExTitle;
    }
    ex.date = validDate_(body.date || ex.date);
    if (ws.pinnedExamTitle === oldExTitle) ws.pinnedExamTitle = ex.title;
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }
  if (m && method === 'DELETE') {
    var delEx = ws.exams.find(function (x) { return x.id === m[1]; });
    ws.exams = ws.exams.filter(function (x) { return x.id !== m[1]; });
    if (delEx && ws.pinnedExamTitle === delEx.title) {
      ws.pinnedExamTitle = ws.exams.length > 0 ? ws.exams[0].title : '';
    }
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  if (route === '/api/milestones' && method === 'POST') {
    var msTitle = String(body.title || '').trim().slice(0, 140);
    if (!msTitle) return { status: 400, error: 'Milestone title is required.' };
    ws.milestones.push({
      id: 'mil_' + randomHex_(5),
      title: msTitle,
      status: 'Pending',
      date: validDate_(body.date),
    });
    saveWorkspace_(user.id, ws);
    return { status: 201, workspace: ws };
  }

  m = route.match(/^\/api\/milestones\/([^/]+)$/);
  if (m && method === 'PATCH') {
    var ms = ws.milestones.find(function (x) { return x.id === m[1]; });
    if (!ms) return { status: 404, error: 'Milestone not found.' };
    if (/^(Pending|In Progress|Completed)$/.test(String(body.status))) ms.status = body.status;
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }
  if (m && method === 'DELETE') {
    ws.milestones = ws.milestones.filter(function (x) { return x.id !== m[1]; });
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  if (route === '/api/scratchpad' && method === 'PUT') {
    ws.scratchpad = String(body.content || '').slice(0, 12000);
    saveWorkspace_(user.id, ws);
    return { status: 200, ok: true };
  }

  if (route === '/api/gk-progress' && method === 'PUT') {
    var dayNum = Number(body.day);
    if (!isFinite(dayNum) || Math.floor(dayNum) !== dayNum || dayNum < 1 || dayNum > 30) {
      return { status: 400, error: 'Invalid GK day.' };
    }
    var prev = ws.gkProgress[dayNum] || { done: false, revised: false };
    ws.gkProgress[dayNum] = {
      done: body.done !== undefined ? Boolean(body.done) : prev.done,
      revised: body.revised !== undefined ? Boolean(body.revised) : prev.revised,
    };
    saveWorkspace_(user.id, ws);
    return { status: 200, workspace: ws };
  }

  return { status: 404, error: 'Endpoint not found: ' + route };
}

var GOAL_ALIAS_GROUPS_ = {
  english: ['english', 'eng', 'vocab', 'vocabulary', 'synonym', 'synonyms', 'antonym', 'idiom', 'idioms', 'ows', 'grammar', 'cloze', 'comprehension', 'blackbook', 'spelling', 'descriptive', 'essay', 'editorial'],
  reasoning: ['reasoning', 'reas', 'puzzle', 'series', 'syllogism', 'coding', 'verbal', 'non-verbal', 'gi'],
  gk: ['gk', 'gs', 'general awareness', 'general knowledge', 'static gk', 'current affairs', 'polity', 'history', 'geography', 'science', 'economics', 'bihar gk', '30-day gk', 'ga'],
  quant: ['quant', 'math', 'maths', 'arithmetic', 'algebra', 'geometry', 'trigonometry', 'mensuration'],
  shorthand: ['shorthand', 'steno', 'stenography', 'dictation', 'pitman', 'transcription', 'kailash', 'outline'],
  typing: ['typing', 'ms word', 'formatting', 'word formatting', 'speed test'],
  computer: ['computer', 'ms excel', 'networking', 'dbms', 'hardware', 'cyber'],
  mock: ['mock', 'cbt', 'pyq', 'simulation'],
  revision: ['revision', 'audit', 'mistake', 'review', 'flashcard'],
  hindi: ['hindi', 'translation'],
};

var BREAK_KWS_ = ['wake up', 'breakfast', 'lunch', 'dinner', 'holiday / rest', 'power rest', 'evening rest', 'short break', 'eye & wrist break', 'early sleep', 'light reading / rest'];

function textHasGoalToken_(hay, tok) {
  var c = String(tok || '').trim().toLowerCase();
  if (!c) return false;
  var h = String(hay || '').toLowerCase();
  if (c.length <= 2) {
    var esc = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?:^|[^a-z0-9])' + esc + '(?:$|[^a-z0-9])', 'i').test(h);
  }
  return h.indexOf(c) >= 0;
}

function scoreSlotForGoal_(goalSubject, slotSubject, slotTaskName, targetSlotTime, slotStartTime) {
  if (targetSlotTime && slotStartTime && cleanTime_(targetSlotTime) === cleanTime_(slotStartTime)) {
    return 120;
  }
  var sNorm = String(slotSubject || '').trim().toLowerCase();
  var tNorm = String(slotTaskName || '').trim().toLowerCase();
  var combined = sNorm + ' ' + tNorm;
  if (sNorm === 'rest' || sNorm === 'break' || BREAK_KWS_.some(function (k) { return combined.indexOf(k) >= 0; })) {
    return 0;
  }
  var gNorm = String(goalSubject || '').trim().toLowerCase();
  if (!gNorm) return 0;
  if (sNorm === gNorm) return 100;
  if (sNorm && textHasGoalToken_(sNorm, gNorm)) return 90;
  if (sNorm && textHasGoalToken_(gNorm, sNorm)) return 82;

  var keys = Object.keys(GOAL_ALIAS_GROUPS_);
  var group = null;
  for (var ki = 0; ki < keys.length; ki++) {
    var aliases = GOAL_ALIAS_GROUPS_[keys[ki]];
    if (aliases.some(function (a) { return textHasGoalToken_(gNorm, a); })) {
      group = keys[ki];
      break;
    }
  }
  if (group) {
    var grpAliases = GOAL_ALIAS_GROUPS_[group];
    if (grpAliases.some(function (a) { return textHasGoalToken_(sNorm, a); })) return 75;
    if (grpAliases.some(function (a) { return textHasGoalToken_(tNorm, a); })) return 60;
  } else if (tNorm && textHasGoalToken_(tNorm, gNorm)) {
    return 65;
  }
  return 0;
}

function appendGoalBatchToTask_(task, batch) {
  if (!Array.isArray(task.goalBatches)) task.goalBatches = [];
  var exists = task.goalBatches.some(function (b) {
    return b.planId === batch.planId && b.batchLabel === batch.batchLabel;
  });
  if (!exists) task.goalBatches.push(batch);
  if (String(task.taskName || '').indexOf(batch.batchLabel) < 0) {
    task.taskName = task.taskName + ' · ' + batch.batchLabel;
  }
  if (!task.goalPlanId) task.goalPlanId = batch.planId;
}

function detachGoalPlanInSlot_(ws, planId, removePendingOnly) {
  var removed = [];
  var kept = [];
  for (var i = 0; i < ws.tasks.length; i++) {
    var t = ws.tasks[i];
    var batches = Array.isArray(t.goalBatches) ? t.goalBatches : [];
    var matching = batches.filter(function (b) { return b.planId === planId; });
    var legacy = t.goalPlanId === planId;
    if (matching.length === 0 && !legacy) {
      kept.push(t);
      continue;
    }
    if (removePendingOnly && t.status === 'Completed') {
      kept.push(t);
      continue;
    }
    var remaining = batches.filter(function (b) { return b.planId !== planId; });
    if (matching.length > 0) {
      removed = removed.concat(matching);
    } else {
      removed.push({ planId: planId, title: t.taskName, batchLabel: t.taskName, itemCount: 0 });
    }
    var isStandalone = (String(t.id || '').indexOf('goal-') === 0 && remaining.length === 0 && !t.sourcePreset) ||
      (matching.length === 0 && legacy);
    if (isStandalone) continue;

    var cleaned = String(t.taskName || '');
    for (var mi = 0; mi < matching.length; mi++) {
      cleaned = cleaned
        .replace(' · ' + matching[mi].batchLabel, '')
        .replace(matching[mi].batchLabel + ' · ', '')
        .replace(matching[mi].batchLabel, '')
        .trim();
    }
    if (!cleaned) continue;
    t.taskName = cleaned;
    t.goalBatches = remaining.length > 0 ? remaining : undefined;
    if (t.goalPlanId === planId) {
      t.goalPlanId = remaining.length > 0 ? remaining[0].planId : undefined;
    }
    kept.push(t);
  }
  ws.tasks = kept;
  return removed;
}

function placeGoalBatchesInSlot_(ws, plan, batches, startDate) {
  var holidaySet = {};
  (ws.extras.holidayDates || []).forEach(function (h) { holidaySet[h.date] = true; });
  var fitMode = plan.fitMode === 'new-slot' ? 'new-slot' : 'existing-slot';
  var targetSlotTime = plan.targetSlotTime ? cleanTime_(plan.targetSlotTime) : '';
  var prefMins = timeToMins_(plan.preferredStart || '08:30');
  var durationMins = Math.max(15, Math.min(240, Math.floor(Number(plan.durationMins) || 30)));

  var hasAnyMatch = fitMode === 'existing-slot' && (
    (ws.masterSlots || []).some(function (s) {
      return scoreSlotForGoal_(plan.subject, s.subject, s.defaultTask || '', targetSlotTime, s.startTime) > 0;
    }) ||
    (ws.tasks || []).some(function (t) {
      return t.date >= startDate && t.status !== 'Completed' &&
        scoreSlotForGoal_(plan.subject, t.subject, t.taskName, targetSlotTime, t.startTime) > 0;
    })
  );

  var attachedCount = 0;
  var newSlotCount = 0;
  var batchIdx = 0;
  var skippedStreak = 0;
  var curDate = startDate;
  var lastDate = startDate;

  for (var guard = 0; batchIdx < batches.length && guard < 365; guard++) {
    if (plan.skipHolidays && holidaySet[curDate]) {
      curDate = addDaysISO_(curDate, 1);
      continue;
    }
    var batch = batches[batchIdx];
    var dayTasks = ws.tasks.filter(function (t) { return t.date === curDate; });
    var weekday = dayNameFromISO_(curDate);
    var masterDay = (ws.masterSlots || []).filter(function (s) { return s.dayOfWeek === weekday; });

    if (fitMode === 'existing-slot') {
      // 1) Existing non-completed task on this day
      var bestTask = null;
      var bestTaskScore = 0;
      var bestTaskDist = 99999;
      for (var ti = 0; ti < dayTasks.length; ti++) {
        var dt = dayTasks[ti];
        if (dt.status === 'Completed') continue;
        var sc = scoreSlotForGoal_(plan.subject, dt.subject, dt.taskName, targetSlotTime, dt.startTime);
        var dist = Math.abs(timeToMins_(dt.startTime) - prefMins);
        if (sc > bestTaskScore || (sc > 0 && sc === bestTaskScore && dist < bestTaskDist)) {
          bestTask = dt;
          bestTaskScore = sc;
          bestTaskDist = dist;
        }
      }
      if (bestTask) {
        appendGoalBatchToTask_(bestTask, batch);
        attachedCount++;
        batchIdx++;
        skippedStreak = 0;
        lastDate = curDate;
        curDate = addDaysISO_(curDate, 1);
        continue;
      }

      // 2) Matching master routine slot for this weekday
      var bestSlot = null;
      var bestSlotScore = 0;
      var bestSlotDist = 99999;
      for (var si = 0; si < masterDay.length; si++) {
        var ms = masterDay[si];
        var msc = scoreSlotForGoal_(plan.subject, ms.subject, ms.defaultTask || '', targetSlotTime, ms.startTime);
        var mdist = Math.abs(timeToMins_(ms.startTime) - prefMins);
        if (msc > bestSlotScore || (msc > 0 && msc === bestSlotScore && mdist < bestSlotDist)) {
          bestSlot = ms;
          bestSlotScore = msc;
          bestSlotDist = mdist;
        }
      }
      if (bestSlot && !hasOverlap_(dayTasks, bestSlot.startTime, bestSlot.endTime)) {
        var baseName = bestSlot.defaultTask || (bestSlot.subject + ' Study Session');
        ws.tasks.push({
          id: 'routine-goal_' + randomHex_(6),
          date: curDate,
          startTime: bestSlot.startTime,
          endTime: bestSlot.endTime,
          subject: bestSlot.subject,
          taskName: baseName + ' · ' + batch.batchLabel,
          status: 'Pending',
          notes: '',
          priority: bestSlot.priority || plan.priority,
          refLink: '',
          sourcePreset: 'routine-slot',
          goalPlanId: plan.id,
          goalBatches: [batch],
        });
        attachedCount++;
        batchIdx++;
        skippedStreak = 0;
        lastDate = curDate;
        curDate = addDaysISO_(curDate, 1);
        continue;
      }

      // 3) Skip non-matching rest days if other weekdays have matching subject slots
      if (hasAnyMatch && skippedStreak < 14) {
        skippedStreak++;
        curDate = addDaysISO_(curDate, 1);
        continue;
      }
    }

    // Fallback or explicit 'new-slot' mode
    var occAll = dayTasks.concat(masterDay.map(function (s) {
      return { id: s.id, startTime: s.startTime, endTime: s.endTime };
    }));
    var free = findNextFreeSlot_(occAll, durationMins, plan.preferredStart || '08:30');
    if (free) {
      ws.tasks.push({
        id: 'goal-' + plan.id + '-' + randomHex_(4),
        date: curDate,
        startTime: free.startTime,
        endTime: free.endTime,
        subject: plan.subject,
        taskName: batch.batchLabel,
        status: 'Pending',
        notes: '[Goal: ' + plan.title + ' ' + plan.startNum + '–' + plan.endNum + ' · ' + plan.perDay + '/day]',
        priority: plan.priority,
        refLink: '',
        goalPlanId: plan.id,
        goalBatches: [batch],
      });
      newSlotCount++;
      batchIdx++;
      skippedStreak = 0;
      lastDate = curDate;
    }
    curDate = addDaysISO_(curDate, 1);
  }

  return {
    totalPlaced: attachedCount + newSlotCount,
    attachedCount: attachedCount,
    newSlotCount: newSlotCount,
    endDate: lastDate,
  };
}

function rebalanceGoalPlanInSlot_(ws, plan, fromDate) {
  var removed = detachGoalPlanInSlot_(ws, plan.id, true);
  if (removed.length === 0) return { rebalancedCount: 0, endDate: fromDate };
  var placed = placeGoalBatchesInSlot_(ws, plan, removed, fromDate);
  return { rebalancedCount: placed.totalPlaced, endDate: placed.endDate };
}

function scheduleGoalPlan_(ws, input) {
  var title = String(input.title || '').trim().slice(0, 100);
  var subject = String(input.subject || 'General').trim().slice(0, 60);
  var startNum = Math.max(1, Math.floor(Number(input.startNum) || 1));
  var endNum = Math.max(startNum, Math.floor(Number(input.endNum) || startNum));
  var perDay = Math.max(1, Math.floor(Number(input.perDay) || 20));
  var durationMins = Math.max(15, Math.min(240, Math.floor(Number(input.durationMins) || 30)));
  var startDate = validDate_(input.startDate);
  var preferredStart = cleanTime_(input.preferredStart || '08:30');
  var priority = /^(Q1|Q2|Q3|Q4)$/.test(String(input.priority)) ? String(input.priority) : 'Q1';
  var fitMode = input.fitMode === 'new-slot' ? 'new-slot' : 'existing-slot';
  var targetSlotTime = input.targetSlotTime ? cleanTime_(input.targetSlotTime) : '';
  if (!title) return { error: 'Goal title is required.' };

  var totalItems = endNum - startNum + 1;
  var daysNeeded = Math.ceil(totalItems / perDay);
  if (daysNeeded > 180) return { error: 'Goal span exceeds 180 days. Increase per-day pace.' };

  var unitLabel = String(input.unitLabel || '').trim().slice(0, 30);
  var plan = {
    id: 'goal_' + randomHex_(5),
    title: title,
    subject: subject,
    unitLabel: unitLabel,
    startNum: startNum,
    endNum: endNum,
    perDay: perDay,
    durationMins: durationMins,
    startDate: startDate,
    preferredStart: preferredStart,
    priority: priority,
    skipHolidays: input.skipHolidays !== false,
    fitMode: fitMode,
    targetSlotTime: targetSlotTime || undefined,
    createdAt: new Date().toISOString(),
  };

  var batches = [];
  var unitSuffix = unitLabel ? ' ' + unitLabel : '';
  for (var cur = startNum; cur <= endNum; cur += perDay) {
    var bEnd = Math.min(endNum, cur + perDay - 1);
    var rLbl = cur === bEnd ? String(cur) : cur + '–' + bEnd;
    batches.push({
      planId: plan.id,
      title: title,
      batchLabel: title + ' (' + rLbl + unitSuffix + ')',
      itemCount: bEnd - cur + 1,
    });
  }

  var placed = placeGoalBatchesInSlot_(ws, plan, batches, startDate);
  ws.extras.goalPlans = [plan].concat(ws.extras.goalPlans || []).slice(0, 40);

  var summary = placed.attachedCount > 0 && placed.newSlotCount === 0
    ? 'Fitted "' + title + '" (' + startNum + '–' + endNum + ' @ ' + perDay + '/day) inside your existing ' + subject + ' slot across ' + placed.totalPlaced + ' day(s) — 0 extra time slots created.'
    : 'Auto-fitted "' + title + '" (' + startNum + '–' + endNum + ') across ' + placed.totalPlaced + ' day(s).';

  return {
    plan: plan,
    addedCount: placed.totalPlaced,
    endDate: placed.endDate,
    summary: summary,
  };
}

// ---------------------------------------------------------------------------
// Study Groups Routes
// ---------------------------------------------------------------------------
function enrichGroup_(group, userId) {
  return Object.assign({}, group, {
    isMember: (group.members || []).some(function (m) { return m.userId === userId; }),
  });
}

function handleGroupRoutes_(route, method, query, user, body) {
  var m;

  if (route === '/api/groups' && method === 'GET') {
    var allG = readAllJsonRows_(SHEET_GROUPS).map(function (r) {
      return enrichGroup_(r.data, user.id);
    }).filter(function (g) { return g.isMember; });
    return { status: 200, groups: allG };
  }

  if (route === '/api/groups' && method === 'POST') {
    var gName = String(body.name || '').trim().slice(0, 80);
    if (!gName) return { status: 400, error: 'Group name is required.' };
    var grp = {
      id: 'grp_' + randomHex_(6),
      name: gName,
      description: String(body.description || '').trim().slice(0, 300),
      examFocus: String(body.examFocus || 'Competitive Exam').trim().slice(0, 80),
      inviteCode: randomHex_(4).toUpperCase(),
      adminId: user.id,
      adminName: user.name,
      members: [{
        userId: user.id,
        name: user.name,
        email: user.email,
        role: 'admin',
        joinedAt: new Date().toISOString(),
      }],
      sharedSlots: [],
      checkIns: [],
      sharedResources: [],
      polls: [],
      peerEssays: [],
      travelTags: [],
      createdAt: new Date().toISOString(),
    };
    upsertJsonRecord_(SHEET_GROUPS, grp.id, grp);
    upsertJsonRecord_(SHEET_MESSAGES, grp.id, []);
    return { status: 201, group: enrichGroup_(grp, user.id) };
  }

  if (route === '/api/groups/join' && method === 'POST') {
    if (!checkRateLimit_('grp-join:' + user.id, 30, 15 * 60 * 1000)) {
      return { status: 429, error: 'Too many join attempts. Please wait a few minutes.' };
    }
    var inv = String(body.inviteCode || '').trim().toUpperCase().slice(0, 16);
    if (!inv) return { status: 400, error: 'A valid invite code is required.' };
    var allGrps = readAllJsonRows_(SHEET_GROUPS);
    var matchG = null;
    for (var i = 0; i < allGrps.length; i++) {
      if (String(allGrps[i].data.inviteCode || '').toUpperCase() === inv) {
        matchG = allGrps[i].data;
        break;
      }
    }
    if (!matchG) return { status: 404, error: 'Invalid invite code.' };
    if (!matchG.members.some(function (mem) { return mem.userId === user.id; })) {
      matchG.members.push({
        userId: user.id,
        name: user.name,
        email: user.email,
        role: 'member',
        joinedAt: new Date().toISOString(),
      });
      upsertJsonRecord_(SHEET_GROUPS, matchG.id, matchG);
    }
    return { status: 200, group: enrichGroup_(matchG, user.id) };
  }

  m = route.match(/^\/api\/groups\/([^/]+)(\/.*)?$/);
  if (!m) return { status: 404, error: 'Group route not found.' };
  var gid = m[1];
  var sub = m[2] || '';
  var gRec = getJsonRecord_(SHEET_GROUPS, gid);
  if (!gRec) return { status: 404, error: 'Study group not found.' };
  var g = gRec.data;
  var isMember = (g.members || []).some(function (mem) { return mem.userId === user.id; });
  if (!isMember) return { status: 403, error: 'Join this group first.' };

  if (sub === '/messages' && method === 'GET') {
    var mRec = getJsonRecord_(SHEET_MESSAGES, gid);
    return { status: 200, messages: mRec ? mRec.data : [] };
  }

  if (sub === '/messages' && method === 'POST') {
    var text = String(body.text || '').trim().slice(0, 1000);
    if (!text) return { status: 400, error: 'Message cannot be empty.' };
    var mRec2 = getJsonRecord_(SHEET_MESSAGES, gid);
    var list = mRec2 ? mRec2.data : [];
    var msg = {
      id: 'msg_' + randomHex_(5),
      groupId: gid,
      userId: user.id,
      userName: user.name,
      text: text,
      createdAt: new Date().toISOString(),
    };
    list.push(msg);
    if (list.length > 250) list = list.slice(-250);
    upsertJsonRecord_(SHEET_MESSAGES, gid, list);
    return { status: 201, message: msg };
  }

  if (sub === '/share-slots' && method === 'POST') {
    if (g.adminId !== user.id) return { status: 403, error: 'Only group admin can publish shared slots.' };
    var sMode = String(body.mode || 'custom');
    var slotsOut = [];
    if (sMode === 'my-routine') {
      var adminWs = getWorkspace_(user.id);
      slotsOut = adminWs.masterSlots.slice(0, 120).map(function (s) {
        return {
          id: 'shr_' + randomHex_(4),
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          subject: s.subject,
          taskName: s.defaultTask || s.subject,
          note: String(body.note || '').trim().slice(0, 200),
        };
      });
    } else if (sMode === 'preset') {
      slotsOut = expandPreset_(String(body.caseId || ''), false, []).map(function (s) {
        return {
          id: 'shr_' + randomHex_(4),
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          subject: s.subject,
          taskName: s.defaultTask || s.subject,
          note: String(body.note || '').trim().slice(0, 200),
        };
      });
    } else if (sMode === 'append-slot') {
      slotsOut = (g.sharedSlots || []).concat([{
        id: 'shr_' + randomHex_(4),
        dayOfWeek: DAYS_OF_WEEK.indexOf(body.dayOfWeek) >= 0 ? body.dayOfWeek : 'Monday',
        startTime: cleanTime_(body.startTime || '09:00'),
        endTime: cleanTime_(body.endTime || '10:00'),
        subject: String(body.subject || 'General').trim().slice(0, 80),
        taskName: String(body.taskName || 'Study Slot').trim().slice(0, 200),
        note: String(body.note || '').trim().slice(0, 200),
      }]);
    } else if (Array.isArray(body.slots)) {
      var incomingSlots = body.slots.slice(0, 120).map(function (s) {
        return {
          id: 'shr_' + randomHex_(4),
          dayOfWeek: DAYS_OF_WEEK.indexOf(s.dayOfWeek) >= 0 ? s.dayOfWeek : 'Monday',
          startTime: cleanTime_(s.startTime || '09:00'),
          endTime: cleanTime_(s.endTime || '10:00'),
          subject: String(s.subject || 'General').trim().slice(0, 80),
          taskName: String(s.taskName || s.subject || 'Study Slot').trim().slice(0, 200),
          note: String(s.note || body.note || '').trim().slice(0, 200),
        };
      });
      if (body.append === true) {
        var existingSigs = {};
        var mergedSlots = (g.sharedSlots || []).slice();
        mergedSlots.forEach(function (e) {
          existingSigs[e.dayOfWeek + '|' + e.startTime + '|' + e.endTime + '|' + e.subject] = true;
        });
        incomingSlots.forEach(function (item) {
          var key = item.dayOfWeek + '|' + item.startTime + '|' + item.endTime + '|' + item.subject;
          if (!existingSigs[key]) {
            existingSigs[key] = true;
            mergedSlots.push(item);
          }
        });
        slotsOut = mergedSlots.slice(0, 120);
      } else {
        slotsOut = incomingSlots;
      }
    }
    if (slotsOut.length === 0) {
      return { status: 400, error: 'No time slots found to share. Select at least one slot first.' };
    }
    g.sharedSlots = slotsOut;
    g.sharedUpdatedAt = new Date().toISOString();
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/import-slots' && method === 'POST') {
    var impWs = getWorkspace_(user.id);
    var impDate = validDate_(body.date);
    var impDay = dayNameFromISO_(impDate);
    var impM = 0;
    var impT = 0;
    var reqIds = Array.isArray(body.slotIds) && body.slotIds.length > 0 ? body.slotIds : null;
    var slotsToImp = (g.sharedSlots || []).filter(function (sl) {
      return !reqIds || reqIds.indexOf(sl.id) >= 0;
    });
    if (slotsToImp.length === 0) {
      return { status: 400, error: 'No matching shared slots selected to import.' };
    }
    slotsToImp.forEach(function (sl) {
      var sameDayMaster = impWs.masterSlots.filter(function (s) { return s.dayOfWeek === sl.dayOfWeek; });
      if (!hasOverlap_(sameDayMaster, sl.startTime, sl.endTime)) {
        impWs.masterSlots.push({
          id: 'ms_' + randomHex_(5),
          dayOfWeek: sl.dayOfWeek,
          startTime: sl.startTime,
          endTime: sl.endTime,
          subject: sl.subject,
          defaultTask: sl.taskName,
          priority: 'Q2',
        });
        impM++;
      }
      if (sl.dayOfWeek === impDay) {
        var cur = impWs.tasks.filter(function (t) { return t.date === impDate; });
        if (!hasOverlap_(cur, sl.startTime, sl.endTime)) {
          impWs.tasks.push({
            id: 'tsk_' + randomHex_(6),
            date: impDate,
            startTime: sl.startTime,
            endTime: sl.endTime,
            subject: sl.subject,
            taskName: '[' + g.name + '] ' + sl.taskName,
            status: 'Pending',
            notes: sl.note || '',
            priority: 'Q2',
            refLink: '',
          });
          impT++;
        }
      }
    });
    saveWorkspace_(user.id, impWs);
    return { status: 200, workspace: impWs, importedMaster: impM, importedTasks: impT };
  }

  if (sub === '/pin-notice' && method === 'PUT') {
    if (g.adminId !== user.id) return { status: 403, error: 'Only admin can pin a notice.' };
    g.pinnedNotice = String(body.notice || '').trim().slice(0, 400);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/check-in' && method === 'POST') {
    var cDate = validDate_(body.date);
    if (!g.checkIns) g.checkIns = [];
    if (!g.checkIns.some(function (c) { return c.userId === user.id && c.date === cDate; })) {
      g.checkIns.push({
        userId: user.id,
        userName: user.name,
        date: cDate,
        time: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'hh:mm a'),
      });
      if (g.checkIns.length > 200) g.checkIns = g.checkIns.slice(-200);
      upsertJsonRecord_(SHEET_GROUPS, gid, g);
    }
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/challenge' && method === 'PUT') {
    g.weeklyChallenge = {
      title: String(body.title || 'Weekly Target').trim().slice(0, 120),
      target: Math.max(1, Number(body.target) || 30),
      progressByUser: (g.weeklyChallenge && g.weeklyChallenge.progressByUser) || {},
      updatedAt: new Date().toISOString(),
    };
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/challenge/increment' && method === 'POST') {
    if (!g.weeklyChallenge) return { status: 400, error: 'No active challenge.' };
    if (!g.weeklyChallenge.progressByUser || typeof g.weeklyChallenge.progressByUser !== 'object') {
      g.weeklyChallenge.progressByUser = {};
    }
    var prevVal = Number(g.weeklyChallenge.progressByUser[user.id] || 0);
    g.weeklyChallenge.progressByUser[user.id] = Math.max(0, prevVal + (Number(body.delta) || 1));
    g.weeklyChallenge.updatedAt = new Date().toISOString();
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/daily-challenge' && method === 'PUT') {
    var dTitle = String(body.title || '').trim().slice(0, 140);
    if (!dTitle) return { status: 400, error: 'Challenge title is required.' };
    var dDate = validDate_(body.date);
    var dType = body.targetType === 'mock' ? 'mock' : (body.targetType === 'custom' ? 'custom' : 'pyq');
    var dMax = Math.max(1, Math.min(500, Math.round(Number(body.maxScore) || 200)));
    var reuse = g.dailyChallenge && g.dailyChallenge.date === dDate && g.dailyChallenge.title === dTitle;
    g.dailyChallenge = {
      id: reuse ? g.dailyChallenge.id : ('dc_' + randomHex_(4)),
      date: dDate,
      title: dTitle,
      targetType: dType,
      maxScore: dMax,
      setBy: user.name,
      updatedAt: new Date().toISOString(),
      submissions: reuse ? (g.dailyChallenge.submissions || []) : [],
    };
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/daily-challenge/submit' && method === 'POST') {
    if (!g.dailyChallenge) return { status: 400, error: 'No active daily challenge yet.' };
    var dDone = body.completed !== false;
    var hasDScore = body.score !== undefined && body.score !== null && String(body.score).trim() !== '';
    var dScore = hasDScore ? Math.max(0, Math.min(g.dailyChallenge.maxScore, Number(body.score) || 0)) : undefined;
    var dNote = String(body.note || '').trim().slice(0, 120);
    var dSubs = (g.dailyChallenge.submissions || []).filter(function (s) { return s.userId !== user.id; });
    var entry = {
      userId: user.id,
      userName: user.name,
      completed: dDone,
      maxScore: g.dailyChallenge.maxScore,
      submittedAt: new Date().toISOString(),
    };
    if (dScore !== undefined) entry.score = dScore;
    if (dNote) entry.note = dNote;
    dSubs.push(entry);
    g.dailyChallenge.submissions = dSubs;
    g.dailyChallenge.updatedAt = new Date().toISOString();
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/shift-comparisons' && method === 'POST') {
    var scLabel = String(body.shiftLabel || '').trim().slice(0, 100);
    if (!scLabel) return { status: 400, error: 'Shift name is required.' };
    var scEng = Math.max(0, Math.min(100, Number(body.eng) || 0));
    var scReas = Math.max(0, Math.min(50, Number(body.reas) || 0));
    var scGk = Math.max(0, Math.min(50, Number(body.gk) || 0));
    var scTotal = Number((scEng + scReas + scGk).toFixed(2));
    var scNorm = scLabel.toLowerCase();
    var scList = (g.shiftComparisons || []).filter(function (e) {
      return !(e.userId === user.id && String(e.shiftLabel || '').trim().toLowerCase() === scNorm);
    });
    scList.unshift({
      id: 'sc_' + randomHex_(4),
      shiftLabel: scLabel,
      userId: user.id,
      userName: user.name,
      eng: scEng,
      reas: scReas,
      gk: scGk,
      total: scTotal,
      updatedAt: new Date().toISOString(),
    });
    g.shiftComparisons = scList.slice(0, 100);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/resources' && method === 'POST') {
    var rUrl = sanitizeUrl_(body.url);
    if (!rUrl) return { status: 400, error: 'Valid https:// URL required.' };
    if (!Array.isArray(g.sharedResources)) g.sharedResources = [];
    g.sharedResources.push({
      id: 'res_' + randomHex_(4),
      title: String(body.title || 'Resource').trim().slice(0, 120),
      url: rUrl,
      category: String(body.category || 'PDF / Notes').trim().slice(0, 40),
      addedBy: user.name,
      createdAt: new Date().toISOString(),
    });
    if (g.sharedResources.length > 100) g.sharedResources = g.sharedResources.slice(-100);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 201, group: enrichGroup_(g, user.id) };
  }

  var delResM = sub.match(/^\/resources\/([^/]+)$/);
  if (delResM && method === 'DELETE') {
    g.sharedResources = (g.sharedResources || []).filter(function (r) { return r.id !== delResM[1]; });
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/polls' && method === 'POST') {
    var pQuestion = String(body.question || '').trim().slice(0, 200);
    if (!pQuestion) return { status: 400, error: 'Poll question is required.' };
    var opts = (Array.isArray(body.options) ? body.options : []).slice(0, 6).map(function (o, idx) {
      return { id: 'opt_' + idx + '_' + randomHex_(2), label: String(o || '').trim().slice(0, 80), voterIds: [] };
    }).filter(function (o) { return Boolean(o.label); });
    if (opts.length < 2) return { status: 400, error: 'At least 2 poll options required.' };
    if (!Array.isArray(g.polls)) g.polls = [];
    g.polls.unshift({
      id: 'poll_' + randomHex_(4),
      question: pQuestion,
      options: opts,
      createdBy: user.name,
      createdAt: new Date().toISOString(),
    });
    g.polls = g.polls.slice(0, 50);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 201, group: enrichGroup_(g, user.id) };
  }

  var voteM = sub.match(/^\/polls\/([^/]+)\/vote$/);
  if (voteM && method === 'POST') {
    var poll = (g.polls || []).find(function (p) { return p.id === voteM[1]; });
    if (!poll) return { status: 404, error: 'Poll not found.' };
    (poll.options || []).forEach(function (o) {
      var vids = Array.isArray(o.voterIds) ? o.voterIds : [];
      o.voterIds = vids.filter(function (v) { return v !== user.id; });
      if (o.id === body.optionId) o.voterIds.push(user.id);
    });
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/dictation-sync' && method === 'POST') {
    g.dictationSync = {
      id: 'dic_' + randomHex_(4),
      passageTitle: String(body.passageTitle || 'Group Dictation').trim().slice(0, 120),
      wpm: Number(body.wpm) || 100,
      startsAt: Date.now() + (Number(body.countdownSec) || 15) * 1000,
      startedBy: user.name,
      submissions: [],
    };
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 201, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/dictation-sync/submit' && method === 'POST') {
    if (!g.dictationSync) return { status: 400, error: 'No active dictation session.' };
    if (!Array.isArray(g.dictationSync.submissions)) g.dictationSync.submissions = [];
    g.dictationSync.submissions = g.dictationSync.submissions.filter(function (s) {
      return s.userId !== user.id;
    });
    g.dictationSync.submissions.push({
      userId: user.id,
      userName: user.name,
      errorPct: Number(body.errorPct) || 0,
      wpm: Number(body.wpm) || 100,
      netTypingWpm: body.netTypingWpm ? Number(body.netTypingWpm) : undefined,
      submittedAt: new Date().toISOString(),
    });
    if (g.dictationSync.submissions.length > 50) {
      g.dictationSync.submissions = g.dictationSync.submissions.slice(-50);
    }
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/peer-essays' && method === 'POST') {
    var content = String(body.content || '').trim().slice(0, 4000);
    if (!content) return { status: 400, error: 'Essay content required.' };
    if (!Array.isArray(g.peerEssays)) g.peerEssays = [];
    g.peerEssays.unshift({
      id: 'pe_' + randomHex_(4),
      authorId: user.id,
      authorName: user.name,
      type: body.type === 'Letter' ? 'Letter' : 'Essay',
      title: String(body.title || 'Untitled Draft').trim().slice(0, 120),
      content: content,
      wordCount: content.split(/\s+/).filter(Boolean).length,
      createdAt: new Date().toISOString(),
      reviews: [],
    });
    g.peerEssays = g.peerEssays.slice(0, 40);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 201, group: enrichGroup_(g, user.id) };
  }

  var revM = sub.match(/^\/peer-essays\/([^/]+)\/review$/);
  if (revM && method === 'POST') {
    var pe = (g.peerEssays || []).find(function (x) { return x.id === revM[1]; });
    if (!pe) return { status: 404, error: 'Essay not found.' };
    if (!Array.isArray(pe.reviews)) pe.reviews = [];
    var clamp20 = function (v) { return Math.max(0, Math.min(20, Number(v) || 0)); };
    var rStruct = clamp20(body.structure);
    var rLegal = clamp20(body.legal);
    var rGram = clamp20(body.grammar);
    var rWord = clamp20(body.wordLimit);
    var rConc = clamp20(body.conclusion);
    var totalScore = rStruct + rLegal + rGram + rWord + rConc;
    pe.reviews = pe.reviews.filter(function (r) { return r.reviewerId !== user.id; });
    pe.reviews.unshift({
      reviewerId: user.id,
      reviewerName: user.name,
      structure: rStruct,
      legal: rLegal,
      grammar: rGram,
      wordLimit: rWord,
      conclusion: rConc,
      total: totalScore,
      comment: String(body.comment || '').trim().slice(0, 500),
      reviewedAt: new Date().toISOString(),
    });
    if (pe.reviews.length > 30) pe.reviews = pe.reviews.slice(0, 30);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/travel-tag' && method === 'POST') {
    var tCity = String(body.city || '').trim().slice(0, 80);
    if (!tCity) return { status: 400, error: 'City name is required.' };
    if (!Array.isArray(g.travelTags)) g.travelTags = [];
    g.travelTags = g.travelTags.filter(function (t) { return t.userId !== user.id; });
    g.travelTags.push({
      userId: user.id,
      userName: user.name,
      examName: String(body.examName || '').trim().slice(0, 100),
      city: tCity,
      shift: String(body.shift || '').trim().slice(0, 40),
      date: validDate_(body.date),
      updatedAt: new Date().toISOString(),
    });
    if (g.travelTags.length > 100) g.travelTags = g.travelTags.slice(-100);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/study-status' && method === 'POST') {
    var stSubj = String(body.subject || '').trim().slice(0, 60);
    var stList = (g.studyStatuses || []).filter(function (s) { return s.userId !== user.id; });
    if (stSubj) {
      stList.unshift({
        userId: user.id,
        userName: user.name,
        subject: stSubj,
        updatedAt: Date.now(),
      });
    }
    g.studyStatuses = stList.slice(0, 100);
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/sprint' && method === 'POST') {
    var spAction = String(body.action || 'start');
    var nowMs = Date.now();
    if (spAction === 'start') {
      var dMin = Math.max(5, Math.min(180, Math.round(Number(body.durationMin) || 50)));
      var spLabel = String(body.label || dMin + 'm Silent Study Sprint').trim().slice(0, 80);
      g.silentSprint = {
        id: 'spr_' + randomHex_(4),
        label: spLabel,
        durationMin: dMin,
        startedAt: nowMs,
        endsAt: nowMs + dMin * 60 * 1000,
        startedById: user.id,
        startedByName: user.name,
        participants: [{ userId: user.id, userName: user.name, joinedAt: nowMs }],
      };
    } else if (spAction === 'join') {
      if (!g.silentSprint || g.silentSprint.endsAt <= nowMs) {
        return { status: 400, error: 'No active silent sprint to join.' };
      }
      if (!Array.isArray(g.silentSprint.participants)) g.silentSprint.participants = [];
      if (!g.silentSprint.participants.some(function (p) { return p.userId === user.id; })) {
        g.silentSprint.participants.push({ userId: user.id, userName: user.name, joinedAt: nowMs });
      }
    } else if (spAction === 'leave') {
      if (g.silentSprint) {
        var spParts = Array.isArray(g.silentSprint.participants) ? g.silentSprint.participants : [];
        g.silentSprint.participants = spParts.filter(function (p) {
          return p.userId !== user.id;
        });
        if (g.silentSprint.participants.length === 0) g.silentSprint = null;
      }
    } else if (spAction === 'stop') {
      if (g.silentSprint && g.adminId !== user.id && g.silentSprint.startedById !== user.id) {
        return { status: 403, error: 'Only sprint host or admin can stop this sprint.' };
      }
      g.silentSprint = null;
    } else {
      return { status: 400, error: 'Invalid sprint action.' };
    }
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/meet-link' && method === 'PUT') {
    if (g.adminId !== user.id) {
      return { status: 403, error: 'Only the group admin can set the meeting room link.' };
    }
    var mRaw = String(body.meetLink || '').trim();
    var mSafe = mRaw ? sanitizeUrl_(mRaw) : '';
    if (mRaw && !mSafe) return { status: 400, error: 'Valid https:// meeting URL required.' };
    g.meetLink = mSafe;
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, group: enrichGroup_(g, user.id) };
  }

  if (sub === '/leave' && method === 'POST') {
    if (g.adminId === user.id) {
      return { status: 400, error: 'Admins should delete the group instead of leaving.' };
    }
    g.members = (g.members || []).filter(function (mem) { return mem.userId !== user.id; });
    if (Array.isArray(g.studyStatuses)) {
      g.studyStatuses = g.studyStatuses.filter(function (s) { return s.userId !== user.id; });
    }
    if (g.silentSprint && Array.isArray(g.silentSprint.participants)) {
      g.silentSprint.participants = g.silentSprint.participants.filter(function (p) { return p.userId !== user.id; });
      if (g.silentSprint.participants.length === 0) g.silentSprint = null;
    }
    upsertJsonRecord_(SHEET_GROUPS, gid, g);
    return { status: 200, ok: true };
  }

  if (sub === '' && method === 'DELETE') {
    if (g.adminId !== user.id) {
      return { status: 403, error: 'Only the group admin can delete this group.' };
    }
    deleteJsonRecord_(SHEET_GROUPS, gid);
    deleteJsonRecord_(SHEET_MESSAGES, gid);
    return { status: 200, ok: true };
  }

  return { status: 404, error: 'Group endpoint not found.' };
}

// ---------------------------------------------------------------------------
// Built-In 4 PDF Routine Presets Expander
// ---------------------------------------------------------------------------
function resolveCaseId_(caseId) {
  var trimmed = String(caseId || '').trim();
  if (trimmed === 'case-4-ssc-cbt-reset') return 'case-4-ssc-reset';
  return trimmed;
}

function expandPreset_(caseId, includeBreaks, customCases) {
  var canonical = resolveCaseId_(caseId);
  var all = BUILTIN_PRESETS.concat(customCases || []);
  var preset = all.find(function (p) { return p.id === canonical; });
  if (!preset) return [];
  var out = [];
  (preset.rows || []).forEach(function (row) {
    if (row.isBreak && !includeBreaks) return;
    WEEKDAYS.forEach(function (day) {
      var subj = row.weekdaySubject;
      var task = row.weekdayTask;
      if (Array.isArray(row.altDays)) {
        for (var a = 0; a < row.altDays.length; a++) {
          if (row.altDays[a].days.indexOf(day) >= 0) {
            subj = row.altDays[a].subject;
            task = row.altDays[a].task;
            break;
          }
        }
      }
      out.push({
        id: 'ms_' + randomHex_(4),
        dayOfWeek: day,
        startTime: cleanTime_(row.startTime),
        endTime: cleanTime_(row.endTime),
        subject: subj,
        defaultTask: task,
        priority: row.priority || 'Q2',
      });
    });
    if (row.saturdayTask && row.saturdayTask.indexOf('Holiday') < 0) {
      out.push({
        id: 'ms_' + randomHex_(4),
        dayOfWeek: 'Saturday',
        startTime: cleanTime_(row.startTime),
        endTime: cleanTime_(row.endTime),
        subject: row.saturdaySubject,
        defaultTask: row.saturdayTask,
        priority: row.priority || 'Q2',
      });
    }
    if (row.sundayTask && row.sundayTask.indexOf('Holiday') < 0 && row.sundayTask.indexOf('Light Reading') < 0) {
      out.push({
        id: 'ms_' + randomHex_(4),
        dayOfWeek: 'Sunday',
        startTime: cleanTime_(row.startTime),
        endTime: cleanTime_(row.endTime),
        subject: row.sundaySubject,
        defaultTask: row.sundayTask,
        priority: row.priority || 'Q2',
      });
    }
  });
  return out;
}

function getBuiltInPresets_() {
  return [
    {
      id: 'case-1-ahc-ps',
      caseNumber: 1,
      rows: [
        { startTime: '06:15', endTime: '07:15', weekdaySubject: 'Vocab', weekdayTask: 'Vocab + Spelling Drill: Focus on legal/editorial vocabulary and commonly misspelled words for transcription accuracy.', saturdaySubject: 'Vocab', saturdayTask: 'Weekly Legal/Editorial Vocab, Spellings & Homophones Revision', sundaySubject: 'Rest', sundayTask: 'Light Reading / Rest', priority: 'Q1' },
        { startTime: '08:11', endTime: '11:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Offline Class: Focus on clean, legible outlines; mark every hesitation word immediately for later repair.', saturdaySubject: 'Forms', saturdayTask: 'AHC PS Result Check, Forms & Unseen Legal Pad-Reading Drill (No Offline Class)', sundaySubject: 'Buffer', sundayTask: 'Catch-Up Buffer: Clear Auto-Shifted Tasks & Error Notebook Audit', priority: 'Q1' },
        { startTime: '12:00', endTime: '13:30', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Transcription #1: Transcribe 1 unseen dictation (80-100 wpm) on PC; log every mistake in an error notebook.', saturdaySubject: 'Shorthand', saturdayTask: 'Saturday AHC PS Full Simulation: 2 Unseen Legal Dictations + Strict PC Error Audit', sundaySubject: 'Revision', sundayTask: 'Weekly Steno Error-Notebook Drill: Rewrite Misread Outlines 10x Cleanly', priority: 'Q1' },
        { startTime: '14:15', endTime: '15:45', weekdaySubject: 'Mock CBT', weekdayTask: 'CBT Sectional / Alternate Mock (Mon/Wed/Fri): Full SSC Mock (push 140 -> 185+/200).', altDays: [{ days: ['Tuesday', 'Thursday'], subject: 'Mock CBT', task: 'CBT Sectional (Tue/Thu): English (45m) + Reasoning (45m) sectional drills.' }], saturdaySubject: 'Mock CBT', saturdayTask: 'CBT Sectional (Sat): English (45m) + Reasoning (45m) Timed Drills', sundaySubject: 'Buffer', sundayTask: 'Sunday Catch-Up Buffer: Weekly 2h Benchmark SSC/Patna HC Mock or Pending Audit', priority: 'Q1' },
        { startTime: '16:00', endTime: '17:00', weekdaySubject: 'Typing', weekdayTask: 'Typing + GK Maintenance (Mon/Tue/Thu): English/Hindi Typing (zero-backspace accuracy; 98.5%+ target).', altDays: [{ days: ['Wednesday', 'Friday'], subject: 'GK & GS', task: 'Typing + GK Maintenance (Wed/Fri): Static GK + Current Affairs.' }], saturdaySubject: 'GK & GS', saturdayTask: 'GK Maintenance (Sat): Static GK + Current Affairs + Weekly Checklist Revision', sundaySubject: 'Rest', sundayTask: 'Holiday / Rest', priority: 'Q2' },
        { startTime: '18:00', endTime: '19:30', weekdaySubject: 'Mock Revision', weekdayTask: 'CBT Revision / Error Analysis: Review only wrong and skipped questions from mocks; revise high-yield GK notes.', saturdaySubject: 'Mock Revision', saturdayTask: 'Weekly CBT Mistake Notebook & High-Yield GK Revision', sundaySubject: 'Revision', sundayTask: 'Weekly Reflection & Next-Week Target Check (185+ CBT / 98%+ Steno)', priority: 'Q1' },
        { startTime: '20:30', endTime: '23:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Test + Transcription #2: 2 unseen court/editorial dictations + PC transcription + drilling hard outlines from the day.', saturdaySubject: 'Shorthand', saturdayTask: 'Saturday Legal Steno Benchmark (<=2% Error Audit) + Hard Outline Repair', sundaySubject: 'Rest', sundayTask: 'Early Sleep & Monday Class Prep', priority: 'Q1' },
      ],
    },
    {
      id: 'case-2-dhc-spa',
      caseNumber: 2,
      rows: [
        { startTime: '06:15', endTime: '07:15', weekdaySubject: 'Vocab', weekdayTask: 'Vocab + Grammar Rules: Idioms, homophones (crucial for steno transcription), and common spelling traps.', saturdaySubject: 'Vocab', saturdayTask: 'Weekly Homophones, Spelling Traps & Grammar Rules Revision', sundaySubject: 'Rest', sundayTask: 'Light Reading / Rest', priority: 'Q1' },
        { startTime: '08:11', endTime: '11:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Offline Class: Push speed 10 wpm above exam requirement so exam speed feels relaxed and steady.', saturdaySubject: 'Forms', saturdayTask: 'DHC Result Check, Forms & +10 WPM Judgment Read-Back Drill (No Offline Class)', sundaySubject: 'Buffer', sundayTask: 'Catch-Up Buffer: Clear Auto-Shifted Tasks & Legal Glossary Review', priority: 'Q1' },
        { startTime: '12:00', endTime: '13:30', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Transcription #1: Legal/judgment matter dictation + full computer transcription + strict error audit.', saturdaySubject: 'Shorthand', saturdayTask: 'Saturday DHC Judgment Benchmark (+10 WPM) + Strict PC Error Audit', sundaySubject: 'Revision', sundayTask: 'Weekly Misread Outlines & Punctuation Repair (10x Clean Rewrite)', priority: 'Q1' },
        { startTime: '14:15', endTime: '15:45', weekdaySubject: 'Mock CBT', weekdayTask: 'CBT Maintenance (Mon/Wed/Fri): Full SSC Mock (push 140 -> 185+/200).', altDays: [{ days: ['Tuesday', 'Thursday'], subject: 'Mock CBT', task: 'CBT Maintenance (Tue/Thu): Reasoning speed drill + English Cloze/PQRS.' }], saturdaySubject: 'Mock CBT', saturdayTask: 'CBT Maintenance (Sat): Reasoning Speed Drill + English Cloze/PQRS', sundaySubject: 'Buffer', sundayTask: 'Sunday Catch-Up Buffer: Weekly 2h Benchmark SSC/Patna HC Mock or Audit', priority: 'Q1' },
        { startTime: '16:00', endTime: '17:00', weekdaySubject: 'Typing', weekdayTask: 'Typing & Patna HC Buffer (Mon/Tue/Wed): English Typing speed & accuracy (keep 98.5%+).', altDays: [{ days: ['Thursday', 'Friday'], subject: 'Computer, Bihar GK & Hindi', task: 'Typing & Patna HC Buffer (Thu/Fri): Computer + Bihar GK (light revision).' }], saturdaySubject: 'Computer, Bihar GK & Hindi', saturdayTask: 'Patna HC Buffer (Sat): Computer + Bihar GK (Weekly Light Revision)', sundaySubject: 'Rest', sundayTask: 'Holiday / Rest', priority: 'Q2' },
        { startTime: '18:00', endTime: '19:30', weekdaySubject: 'Mock Revision', weekdayTask: 'Mock Revision + GK: Revise mock mistakes and complete 30 minutes of high-yield GK (Polity, History, Current Affairs).', saturdaySubject: 'Mock Revision', saturdayTask: 'Weekly Mock Error Audit + High-Yield Polity, History & CA Revision', sundaySubject: 'Revision', sundayTask: 'Weekly Reflection & Next-Week Accuracy Target Check', priority: 'Q1' },
        { startTime: '20:30', endTime: '23:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Test + Outline Repair: 2 unseen dictations + PC transcription; rewrite every misread outline 10 times cleanly.', saturdaySubject: 'Shorthand', saturdayTask: 'Full DHC Skill Test Simulation (2 Unseen Passages + 10x Outline Repair)', sundaySubject: 'Rest', sundayTask: 'Early Sleep & Monday Class Prep', priority: 'Q1' },
      ],
    },
    {
      id: 'case-3-dual-ahc-dhc',
      caseNumber: 3,
      rows: [
        { startTime: '06:15', endTime: '07:00', weekdaySubject: 'Vocab', weekdayTask: 'Spelling & Homophones: Strictly steno-relevant words: legal terms, punctuation rules, and confusing word pairs.', saturdaySubject: 'Vocab', saturdayTask: 'Weekly Legal Terms, Punctuation Rules & Confusing Word Pairs Audit', sundaySubject: 'Rest', sundayTask: 'Light Legal Glossary Review / Rest', priority: 'Q1' },
        { startTime: '08:11', endTime: '11:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Offline Class: High-focus dictation; treat every class dictation as a real final examination.', saturdaySubject: 'Forms', saturdayTask: 'AHC PS & DHC Exam Updates, Admit Cards & Timed Pad Reading Drill (No Offline Class)', sundaySubject: 'Buffer', sundayTask: 'Catch-Up Buffer: Clear Auto-Shifted Tasks & Dual Skill Checklist', priority: 'Q1' },
        { startTime: '12:00', endTime: '13:45', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Exam Simulation #1: Unseen dictation (Court/Legal matter) + timed PC transcription + strict error calculation.', saturdaySubject: 'Shorthand', saturdayTask: 'Saturday Dual Simulation #1: AHC PS Legal + DHC Judgment Timed Transcription (98%+)', sundaySubject: 'Revision', sundayTask: 'Weekly Dual Error-Book Revision & Hard Outlines Clean-Up', priority: 'Q1' },
        { startTime: '14:30', endTime: '15:30', weekdaySubject: 'Typing', weekdayTask: 'Typing Accuracy Drill: 30 minutes English + 30 minutes Hindi typing (keep 98%+ accuracy intact).', saturdaySubject: 'Typing', saturdayTask: 'Saturday Dual Typing Benchmark (30m English + 30m Hindi at 98.5%+ Accuracy)', sundaySubject: 'Rest', sundayTask: 'Holiday / Finger & Wrist Rest', priority: 'Q2' },
        { startTime: '16:00', endTime: '17:30', weekdaySubject: 'English & GK', weekdayTask: 'CBT Survival Slot (Mon-Fri): 45m English practice + 45m GK/Reasoning revision to prevent score drop.', saturdaySubject: 'Mock CBT', saturdayTask: 'CBT Survival Full Mock (Sat/Sun Only): 1 Full Timed CBT Mock', sundaySubject: 'Mock CBT', sundayTask: 'CBT Survival Full Mock (Sat/Sun Only): 1 Full Mock or Weekly Error Audit', priority: 'Q2' },
        { startTime: '18:15', endTime: '20:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Exam Simulation #2: Unseen dictation (Editorial/Parliamentary matter) + timed PC transcription.', saturdaySubject: 'Shorthand', saturdayTask: 'Saturday Dual Simulation #2: Editorial/Parliamentary Timed PC Transcription', sundaySubject: 'Rest', sundayTask: 'Holiday / Rest', priority: 'Q1' },
        { startTime: '20:45', endTime: '23:00', weekdaySubject: 'Shorthand', weekdayTask: "Error-Book & Outline Practice: Fix all errors from Simulations #1 & #2; practice next day's offline class matter.", saturdaySubject: 'Shorthand', saturdayTask: "Weekly Dual Error-Book Audit + Next Week's Legal Phrasebook Polish", sundaySubject: 'Rest', sundayTask: 'Early Sleep & Monday Class Prep', priority: 'Q1' },
      ],
    },
    {
      id: 'case-4-ssc-reset',
      caseNumber: 4,
      rows: [
        { startTime: '06:15', endTime: '07:15', weekdaySubject: 'Vocab', weekdayTask: 'Vocab (SSC PYQ): Blackbook / SSC PYQ idioms, one-word substitutions, synonyms-antonyms + daily revision.', saturdaySubject: 'Vocab', saturdayTask: 'Weekly Blackbook / SSC PYQ Vocab Cumulative Test & Revision', sundaySubject: 'Rest', sundayTask: 'Light Reading / Rest', priority: 'Q1' },
        { startTime: '08:11', endTime: '11:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Offline Class: Focus purely on accuracy and outline clarity rather than rushing speed.', saturdaySubject: 'Forms', saturdayTask: 'Form Search, SSC / Patna HC Notifications & Clean 80 WPM Outline Drill (No Offline Class)', sundaySubject: 'Buffer', sundayTask: 'Catch-Up Buffer: Clear Auto-Shifted Tasks & Weekly Target Check', priority: 'Q1' },
        { startTime: '12:00', endTime: '13:15', weekdaySubject: 'GK & GS', weekdayTask: 'GK (Structured): 45m Static GK + Current Affairs; 30m PYQ MCQ practice (target 43+/50).', saturdaySubject: 'GK & GS', saturdayTask: 'Weekly 30-Day GK Checklist & SSC PYQ MCQ Revision (43+/50 Push)', sundaySubject: 'Revision', sundayTask: 'Weekly GK Mistake Notebook & Static GK Consolidation', priority: 'Q1' },
        { startTime: '13:45', endTime: '15:45', weekdaySubject: 'Mock CBT', weekdayTask: 'CBT Core Block (Mon/Wed/Fri): Full SSC Mock (2 hrs - push 140 -> 185+/200).', altDays: [{ days: ['Tuesday', 'Thursday'], subject: 'English & Reasoning', task: 'CBT Core Block (Tue/Thu): 1 hr English + 1 hr Reasoning weak chapters drill.' }], saturdaySubject: 'English & Reasoning', saturdayTask: 'CBT Core Block (Sat): 1 hr English + 1 hr Reasoning Weak Chapters Drill', sundaySubject: 'Buffer', sundayTask: 'Sunday Catch-Up Buffer: Weekly 185+ Benchmark Mock CBT Audit', priority: 'Q1' },
        { startTime: '16:00', endTime: '17:00', weekdaySubject: 'Typing', weekdayTask: 'Patna HC + Typing (Mon/Tue): English + Hindi Typing (maintain 98.5%+ accuracy).', altDays: [{ days: ['Wednesday', 'Thursday', 'Friday'], subject: 'Computer, Bihar GK & Hindi', task: 'Patna HC + Typing (Wed-Fri): Computer, Bihar GK, and Hindi (for Patna HC).' }], saturdaySubject: 'Computer, Bihar GK & Hindi', saturdayTask: 'Patna HC + Typing (Sat): Computer, Bihar GK, and Hindi Weekly Revision', sundaySubject: 'Rest', sundayTask: 'Holiday / Rest', priority: 'Q2' },
        { startTime: '18:00', endTime: '20:00', weekdaySubject: 'Mock Revision', weekdayTask: "Deep Mock Analysis & Drills (Mon/Wed/Fri): Full error analysis from today's mock.", altDays: [{ days: ['Tuesday', 'Thursday'], subject: 'Mock Revision', task: 'Deep Mock Analysis & Drills (Tue/Thu): 2x Reasoning sectionals (25m each) + 1x English sectional + review.' }], saturdaySubject: 'Mock Revision', saturdayTask: 'Deep Drills (Sat): 2x Reasoning Sectionals (25m each) + 1x English Sectional + Full Review', sundaySubject: 'Revision', sundayTask: 'Weekly Mistake Notebook & Weak-Topic Rules Audit', priority: 'Q1' },
        { startTime: '20:45', endTime: '23:00', weekdaySubject: 'Shorthand', weekdayTask: 'Steno Accuracy Block: 1 unseen dictation + mandatory PC transcription + error log (never skip transcription).', saturdaySubject: 'Shorthand', saturdayTask: 'Saturday 80 WPM SSC / Patna HC Steno Accuracy Test (<=2% Errors + PC Transcription)', sundaySubject: 'Rest', sundayTask: 'Early Sleep & Monday Class Prep', priority: 'Q1' },
      ],
    },
  ];
}
