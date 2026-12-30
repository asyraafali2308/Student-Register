(() => {
  "use strict";

  const STORAGE_KEYS = {
    session: "rollcall_session_v1",
    students: "rollcall_students_v1",
    records: "rollcall_records_v1",
  };

  // Demo instructor account for local browser-only sign-in.
  const DEMO_USER = {
    email: "teacher@school.edu",
    password: "attend123",
    name: "Prof. Morgan",
    initials: "PM",
  };

  const CLASSES = [
    { id: "CS101", name: "CS 101 — Intro to Programming" },
    { id: "MATH204", name: "MATH 204 — Linear Algebra" },
    { id: "ENG110", name: "ENG 110 — Academic Writing" },
  ];

  const DEFAULT_STUDENTS = [
    { id: "S1001", name: "Aiden Brooks", classId: "CS101" },
    { id: "S1002", name: "Chloe Kim", classId: "CS101" },
    { id: "S1003", name: "Daniel Rivera", classId: "CS101" },
    { id: "S1004", name: "Emma Watson", classId: "CS101" },
    { id: "S1005", name: "Lucas Nguyen", classId: "CS101" },
    { id: "S1006", name: "Hannah Okafor", classId: "MATH204" },
    { id: "S1007", name: "Isaac Morales", classId: "MATH204" },
    { id: "S1008", name: "Mia Chen", classId: "MATH204" },
    { id: "S1009", name: "Noah Patel", classId: "ENG110" },
    { id: "S1010", name: "Sofia Alvarez", classId: "ENG110" },
    { id: "S1011", name: "Liam Gallagher", classId: "ENG110" },
  ];

  // Runtime state
  let students = [];
  let records = []; // { date, classId, studentId, status, note }
  let draftEntries = new Map(); // studentId -> { status, note }
  let isDirty = false;
  let currentTab = "record";
  let currentSubview = "log";
  let toastTimer = null;

  // ---------- Helpers ----------
  function formatDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getTodayISO() {
    return formatDateISO(new Date());
  }

  function getRecentWeekdays(count) {
    const dates = [];
    const cursor = new Date();
    cursor.setDate(cursor.getDate() - 1);
    while (dates.length < count) {
      const day = cursor.getDay();
      if (day !== 0 && day !== 6) {
        dates.push(formatDateISO(cursor));
      }
      cursor.setDate(cursor.getDate() - 1);
    }
    return dates.reverse();
  }

  function buildSeedRecords(studentList) {
    const days = getRecentWeekdays(4);
    const seeded = [];
    const statuses = ["present", "present", "present", "present", "late", "absent"];
    days.forEach((date, dayIdx) => {
      studentList.forEach((student, sIdx) => {
        const pick = (dayIdx * 3 + sIdx) % statuses.length;
        // Keep most students present with a few realistic late/absent marks.
        let status = statuses[pick];
        if (dayIdx === 0 && sIdx === 2) status = "absent";
        if (dayIdx === 1 && sIdx === 4) status = "late";
        if (dayIdx === 2 && sIdx === 6) status = "absent";
        if (dayIdx === 3 && sIdx === 1) status = "late";
        let note = "";
        if (status === "absent") note = "Notified via email";
        if (status === "late") note = "Arrived 10 min late";
        seeded.push({
          date,
          classId: student.classId,
          studentId: student.id,
          status,
          note,
        });
      });
    });
    return seeded;
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function getClassName(classId) {
    const found = CLASSES.find((c) => c.id === classId);
    return found ? found.id : classId;
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function csvCell(val) {
    const text = String(val ?? "");
    if (/[",\n]/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  }

  function showToast(message, type = "") {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.className = "toast" + (type ? ` ${type}` : "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  // ---------- Storage Bootstrap ----------
  function initData() {
    const storedStudents = loadJSON(STORAGE_KEYS.students, null);
    if (Array.isArray(storedStudents) && storedStudents.length > 0) {
      students = storedStudents;
    } else {
      students = DEFAULT_STUDENTS.slice();
      saveJSON(STORAGE_KEYS.students, students);
    }

    const storedRecords = loadJSON(STORAGE_KEYS.records, null);
    if (Array.isArray(storedRecords)) {
      records = storedRecords;
    } else {
      records = buildSeedRecords(students);
      saveJSON(STORAGE_KEYS.records, records);
    }
  }

  function getSession() {
    return loadJSON(STORAGE_KEYS.session, null);
  }

  function setSession(user) {
    saveJSON(STORAGE_KEYS.session, user);
  }

  function clearSession() {
    localStorage.removeItem(STORAGE_KEYS.session);
  }

  // ---------- Elements ----------
  const loginView = document.getElementById("login-view");
  const appView = document.getElementById("app-view");
  const loginForm = document.getElementById("login-form");
  const loginEmail = document.getElementById("login-email");
  const loginPassword = document.getElementById("login-password");
  const loginError = document.getElementById("login-error");
  const togglePasswordBtn = document.getElementById("toggle-password");
  const fillDemoBtn = document.getElementById("fill-demo-btn");
  const logoutBtn = document.getElementById("logout-btn");

  const recordClassEl = document.getElementById("record-class");
  const recordDateEl = document.getElementById("record-date");
  const recordSearchEl = document.getElementById("record-search");
  const recordTbody = document.getElementById("record-tbody");
  const recordEmpty = document.getElementById("record-empty");
  const saveStateEl = document.getElementById("save-state");
  const markAllPresentBtn = document.getElementById("mark-all-present-btn");
  const saveAttendanceBtn = document.getElementById("save-attendance-btn");

  const viewClassEl = document.getElementById("view-class");
  const viewFromEl = document.getElementById("view-from");
  const viewToEl = document.getElementById("view-to");
  const viewStatusEl = document.getElementById("view-status");
  const viewSearchEl = document.getElementById("view-search");
  const clearFiltersBtn = document.getElementById("clear-filters-btn");
  const exportCsvBtn = document.getElementById("export-csv-btn");
  const viewLogTbody = document.getElementById("view-log-tbody");
  const viewLogEmpty = document.getElementById("view-log-empty");
  const viewSummaryTbody = document.getElementById("view-summary-tbody");
  const viewSummaryEmpty = document.getElementById("view-summary-empty");

  const studentModal = document.getElementById("student-modal");
  const addStudentBtn = document.getElementById("add-student-btn");
  const closeModalBtn = document.getElementById("close-modal-btn");
  const cancelModalBtn = document.getElementById("cancel-modal-btn");
  const addStudentForm = document.getElementById("add-student-form");
  const newStudentName = document.getElementById("new-student-name");
  const newStudentId = document.getElementById("new-student-id");
  const newStudentClass = document.getElementById("new-student-class");
  const modalError = document.getElementById("modal-error");

  // ---------- Populate Selects ----------
  function populateClassSelects() {
    const classOptions = CLASSES.map(
      (c) => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`
    ).join("");
    recordClassEl.innerHTML = classOptions;
    newStudentClass.innerHTML = classOptions;
    viewClassEl.innerHTML = `<option value="all">All classes</option>${classOptions}`;
  }

  // ---------- Auth & Routing ----------
  function showLogin() {
    appView.hidden = true;
    loginView.hidden = false;
    loginError.hidden = true;
    loginEmail.focus();
  }

  function showApp(user) {
    document.getElementById("user-name").textContent = user.name;
    document.getElementById("user-email").textContent = user.email;
    document.getElementById("user-avatar").textContent = user.initials;
    loginView.hidden = true;
    appView.hidden = false;
    loadDraftForCurrentSelection();
    renderRecordTable();
    renderViewAttendance();
    switchTab(currentTab);
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    document.getElementById("tab-record").hidden = tab !== "record";
    document.getElementById("tab-view").hidden = tab !== "view";
    if (tab === "view") {
      renderViewAttendance();
    } else {
      renderRecordTable();
    }
  }

  // ---------- Record Attendance ----------
  function loadDraftForCurrentSelection() {
    const classId = recordClassEl.value;
    const date = recordDateEl.value;
    draftEntries = new Map();

    const existingForSession = records.filter(
      (r) => r.classId === classId && r.date === date
    );
    const existingMap = new Map(existingForSession.map((r) => [r.studentId, r]));

    students
      .filter((s) => s.classId === classId)
      .forEach((student) => {
        const saved = existingMap.get(student.id);
        draftEntries.set(student.id, {
          status: saved ? saved.status : "present",
          note: saved ? saved.note || "" : "",
        });
      });

    isDirty = false;
    updateSaveState(existingForSession.length > 0);
  }

  function updateSaveState(hasSaved) {
    saveStateEl.className = "save-state";
    if (isDirty) {
      saveStateEl.textContent = "Unsaved changes";
      saveStateEl.classList.add("dirty");
    } else if (hasSaved) {
      saveStateEl.textContent = `Saved for ${recordDateEl.value}`;
      saveStateEl.classList.add("saved");
    } else {
      saveStateEl.textContent = "Not saved yet for this date";
    }
  }

  function updateRecordSummary() {
    const classStudents = students.filter((s) => s.classId === recordClassEl.value);
    let present = 0;
    let late = 0;
    let absent = 0;
    classStudents.forEach((s) => {
      const entry = draftEntries.get(s.id);
      if (!entry) return;
      if (entry.status === "present") present += 1;
      else if (entry.status === "late") late += 1;
      else if (entry.status === "absent") absent += 1;
    });
    document.getElementById("stat-total").textContent = classStudents.length;
    document.getElementById("stat-present").textContent = present;
    document.getElementById("stat-late").textContent = late;
    document.getElementById("stat-absent").textContent = absent;
  }

  function renderRecordTable() {
    const classId = recordClassEl.value;
    const query = recordSearchEl.value.trim().toLowerCase();
    const classStudents = students
      .filter((s) => s.classId === classId)
      .filter((s) => {
        if (!query) return true;
        return (
          s.name.toLowerCase().includes(query) ||
          s.id.toLowerCase().includes(query)
        );
      });

    if (classStudents.length === 0) {
      recordTbody.innerHTML = "";
      recordEmpty.hidden = false;
    } else {
      recordEmpty.hidden = true;
      recordTbody.innerHTML = classStudents
        .map((student) => {
          const entry = draftEntries.get(student.id) || {
            status: "present",
            note: "",
          };
          const statusBtn = (value, label) => {
            const activeClass =
              entry.status === value ? ` active-${value}` : "";
            return `<button type="button" class="status-btn${activeClass}" data-action="set-status" data-student-id="${escapeHTML(student.id)}" data-status="${value}">${label}</button>`;
          };
          return `
            <tr>
              <td class="student-id">${escapeHTML(student.id)}</td>
              <td class="student-name">${escapeHTML(student.name)}</td>
              <td>
                <div class="status-group" role="group" aria-label="Status for ${escapeHTML(student.name)}">
                  ${statusBtn("present", "Present")}
                  ${statusBtn("late", "Late")}
                  ${statusBtn("absent", "Absent")}
                </div>
              </td>
              <td>
                <input
                  type="text"
                  class="note-input"
                  placeholder="Add note..."
                  value="${escapeHTML(entry.note)}"
                  data-action="set-note"
                  data-student-id="${escapeHTML(student.id)}"
                >
              </td>
            </tr>
          `;
        })
        .join("");
    }

    updateRecordSummary();
  }

  function saveCurrentAttendance() {
    const classId = recordClassEl.value;
    const date = recordDateEl.value;
    if (!date) {
      showToast("Please select a date first.", "error");
      return;
    }
    const classStudents = students.filter((s) => s.classId === classId);
    if (classStudents.length === 0) {
      showToast("No students in this class to save.", "error");
      return;
    }

    // Remove existing records for this class + date, then append updated entries.
    records = records.filter((r) => !(r.classId === classId && r.date === date));
    classStudents.forEach((student) => {
      const entry = draftEntries.get(student.id) || { status: "present", note: "" };
      records.push({
        date,
        classId,
        studentId: student.id,
        status: entry.status,
        note: entry.note.trim(),
      });
    });

    saveJSON(STORAGE_KEYS.records, records);
    isDirty = false;
    updateSaveState(true);
    showToast(`Attendance saved for ${classId} on ${date}.`, "success");
  }

  // ---------- View Attendance ----------
  function getFilteredRecords() {
    const classId = viewClassEl.value;
    const from = viewFromEl.value;
    const to = viewToEl.value;
    const status = viewStatusEl.value;
    const query = viewSearchEl.value.trim().toLowerCase();
    const studentMap = new Map(students.map((s) => [s.id, s]));

    return records
      .filter((r) => {
        if (classId !== "all" && r.classId !== classId) return false;
        if (from && r.date < from) return false;
        if (to && r.date > to) return false;
        if (status !== "all" && r.status !== status) return false;
        if (query) {
          const student = studentMap.get(r.studentId);
          const name = student ? student.name.toLowerCase() : "";
          const id = r.studentId.toLowerCase();
          const note = (r.note || "").toLowerCase();
          if (!name.includes(query) && !id.includes(query) && !note.includes(query)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        if (a.classId !== b.classId) return a.classId.localeCompare(b.classId);
        return a.studentId.localeCompare(b.studentId);
      });
  }

  function renderViewAttendance() {
    const filtered = getFilteredRecords();
    const studentMap = new Map(students.map((s) => [s.id, s]));

    // KPIs
    const total = filtered.length;
    const present = filtered.filter((r) => r.status === "present").length;
    const late = filtered.filter((r) => r.status === "late").length;
    const absent = filtered.filter((r) => r.status === "absent").length;
    const sessions = new Set(filtered.map((r) => `${r.date}|${r.classId}`)).size;
    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : null;

    document.getElementById("kpi-rate").textContent = rate === null ? "—" : `${rate}%`;
    document.getElementById("kpi-total").textContent = total;
    document.getElementById("kpi-sessions").textContent =
      sessions === 1 ? "1 session" : `${sessions} sessions`;
    document.getElementById("kpi-present").textContent = present;
    document.getElementById("kpi-missed").textContent = late + absent;
    document.getElementById("kpi-missed-detail").textContent = `${late} late, ${absent} absent`;

    // Attendance Log table
    if (filtered.length === 0) {
      viewLogTbody.innerHTML = "";
      viewLogEmpty.hidden = false;
    } else {
      viewLogEmpty.hidden = true;
      viewLogTbody.innerHTML = filtered
        .map((r) => {
          const student = studentMap.get(r.studentId);
          const studentName = student ? student.name : "Unknown student";
          return `
            <tr>
              <td>${escapeHTML(r.date)}</td>
              <td><span class="class-pill">${escapeHTML(getClassName(r.classId))}</span></td>
              <td class="student-id">${escapeHTML(r.studentId)}</td>
              <td class="student-name">${escapeHTML(studentName)}</td>
              <td><span class="badge badge-${escapeHTML(r.status)}">${escapeHTML(r.status)}</span></td>
              <td>${r.note ? escapeHTML(r.note) : '<span style="color:#94a3b8;">&mdash;</span>'}</td>
              <td class="num">
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  data-action="edit-session"
                  data-date="${escapeHTML(r.date)}"
                  data-class-id="${escapeHTML(r.classId)}"
                >Edit</button>
              </td>
            </tr>
          `;
        })
        .join("");
    }

    // Student Summary table
    const grouped = new Map();
    filtered.forEach((r) => {
      if (!grouped.has(r.studentId)) {
        const student = studentMap.get(r.studentId);
        grouped.set(r.studentId, {
          id: r.studentId,
          name: student ? student.name : "Unknown student",
          classId: r.classId,
          sessions: 0,
          present: 0,
          late: 0,
          absent: 0,
        });
      }
      const row = grouped.get(r.studentId);
      row.sessions += 1;
      row[r.status] += 1;
    });

    const summaryRows = Array.from(grouped.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    if (summaryRows.length === 0) {
      viewSummaryTbody.innerHTML = "";
      viewSummaryEmpty.hidden = false;
    } else {
      viewSummaryEmpty.hidden = true;
      viewSummaryTbody.innerHTML = summaryRows
        .map((row) => {
          const pct =
            row.sessions > 0
              ? Math.round(((row.present + row.late) / row.sessions) * 100)
              : 0;
          const fillClass = pct < 75 ? "low" : pct < 90 ? "warn" : "";
          return `
            <tr>
              <td class="student-id">${escapeHTML(row.id)}</td>
              <td class="student-name">${escapeHTML(row.name)}</td>
              <td><span class="class-pill">${escapeHTML(getClassName(row.classId))}</span></td>
              <td class="num">${row.sessions}</td>
              <td class="num text-present">${row.present}</td>
              <td class="num text-late">${row.late}</td>
              <td class="num text-absent">${row.absent}</td>
              <td>
                <div class="rate-cell">
                  <div class="rate-track">
                    <div class="rate-fill ${fillClass}" style="width: ${pct}%"></div>
                  </div>
                  <span class="rate-text">${pct}%</span>
                </div>
              </td>
            </tr>
          `;
        })
        .join("");
    }
  }

  function exportFilteredCSV() {
    const filtered = getFilteredRecords();
    if (filtered.length === 0) {
      showToast("No records to export.", "error");
      return;
    }
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const header = ["Date", "Class", "Student ID", "Student Name", "Status", "Note"];
    const lines = [header.join(",")];
    filtered.forEach((r) => {
      const student = studentMap.get(r.studentId);
      lines.push(
        [
          r.date,
          r.classId,
          r.studentId,
          student ? student.name : "Unknown",
          r.status,
          r.note || "",
        ]
          .map(csvCell)
          .join(",")
      );
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${getTodayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filtered.length} records to CSV.`, "success");
  }

  // ---------- Add Student Modal ----------
  function openStudentModal() {
    modalError.hidden = true;
    addStudentForm.reset();
    newStudentClass.value = recordClassEl.value;
    const nextNum = 1001 + students.length;
    newStudentId.value = `S${nextNum}`;
    studentModal.hidden = false;
    newStudentName.focus();
  }

  function closeStudentModal() {
    studentModal.hidden = true;
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    // Login
    togglePasswordBtn.addEventListener("click", () => {
      const showing = loginPassword.type === "text";
      loginPassword.type = showing ? "password" : "text";
      togglePasswordBtn.setAttribute(
        "aria-label",
        showing ? "Show password" : "Hide password"
      );
    });

    fillDemoBtn.addEventListener("click", () => {
      loginEmail.value = DEMO_USER.email;
      loginPassword.value = DEMO_USER.password;
      loginError.hidden = true;
    });

    loginForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = loginEmail.value.trim().toLowerCase();
      const password = loginPassword.value;

      if (!email || !password) {
        loginError.textContent = "Please enter both email and password.";
        loginError.hidden = false;
        return;
      }

      if (email !== DEMO_USER.email || password !== DEMO_USER.password) {
        loginError.textContent =
          "Invalid credentials. Try teacher@school.edu / attend123.";
        loginError.hidden = false;
        return;
      }

      loginError.hidden = true;
      const user = {
        email: DEMO_USER.email,
        name: DEMO_USER.name,
        initials: DEMO_USER.initials,
      };
      setSession(user);
      showApp(user);
      showToast(`Welcome back, ${user.name}.`, "success");
    });

    logoutBtn.addEventListener("click", () => {
      clearSession();
      loginPassword.value = "";
      showLogin();
    });

    // Navigation tabs
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Sub-tabs in View Attendance
    document.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentSubview = btn.dataset.subview;
        document.querySelectorAll(".seg-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.subview === currentSubview);
        });
        document.getElementById("subview-log").hidden = currentSubview !== "log";
        document.getElementById("subview-summary").hidden =
          currentSubview !== "summary";
      });
    });

    // Record controls
    recordClassEl.addEventListener("change", () => {
      loadDraftForCurrentSelection();
      renderRecordTable();
    });

    recordDateEl.addEventListener("change", () => {
      loadDraftForCurrentSelection();
      renderRecordTable();
    });

    recordSearchEl.addEventListener("input", renderRecordTable);

    markAllPresentBtn.addEventListener("click", () => {
      students
        .filter((s) => s.classId === recordClassEl.value)
        .forEach((s) => {
          const current = draftEntries.get(s.id) || { status: "present", note: "" };
          draftEntries.set(s.id, { ...current, status: "present" });
        });
      isDirty = true;
      updateSaveState(false);
      renderRecordTable();
    });

    saveAttendanceBtn.addEventListener("click", saveCurrentAttendance);

    recordTbody.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action='set-status']");
      if (!btn) return;
      const studentId = btn.dataset.studentId;
      const status = btn.dataset.status;
      const current = draftEntries.get(studentId) || { status: "present", note: "" };
      draftEntries.set(studentId, { ...current, status });
      isDirty = true;
      updateSaveState(false);
      renderRecordTable();
    });

    recordTbody.addEventListener("input", (e) => {
      const input = e.target.closest("input[data-action='set-note']");
      if (!input) return;
      const studentId = input.dataset.studentId;
      const current = draftEntries.get(studentId) || { status: "present", note: "" };
      draftEntries.set(studentId, { ...current, note: input.value });
      isDirty = true;
      updateSaveState(false);
    });

    // View filters
    [viewClassEl, viewFromEl, viewToEl, viewStatusEl].forEach((el) => {
      el.addEventListener("change", renderViewAttendance);
    });
    viewSearchEl.addEventListener("input", renderViewAttendance);

    clearFiltersBtn.addEventListener("click", () => {
      viewClassEl.value = "all";
      viewFromEl.value = "";
      viewToEl.value = "";
      viewStatusEl.value = "all";
      viewSearchEl.value = "";
      renderViewAttendance();
    });

    exportCsvBtn.addEventListener("click", exportFilteredCSV);

    viewLogTbody.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action='edit-session']");
      if (!btn) return;
      recordClassEl.value = btn.dataset.classId;
      recordDateEl.value = btn.dataset.date;
      loadDraftForCurrentSelection();
      switchTab("record");
    });

    // Add student modal
    addStudentBtn.addEventListener("click", openStudentModal);
    closeModalBtn.addEventListener("click", closeStudentModal);
    cancelModalBtn.addEventListener("click", closeStudentModal);
    studentModal.addEventListener("click", (e) => {
      if (e.target === studentModal) closeStudentModal();
    });

    addStudentForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = newStudentName.value.trim();
      const id = newStudentId.value.trim().toUpperCase();
      const classId = newStudentClass.value;

      if (!name || !id) {
        modalError.textContent = "Please fill in both name and student ID.";
        modalError.hidden = false;
        return;
      }

      if (students.some((s) => s.id.toUpperCase() === id)) {
        modalError.textContent = `Student ID "${id}" already exists.`;
        modalError.hidden = false;
        return;
      }

      students.push({ id, name, classId });
      saveJSON(STORAGE_KEYS.students, students);
      closeStudentModal();

      recordClassEl.value = classId;
      loadDraftForCurrentSelection();
      renderRecordTable();
      showToast(`Added ${name} (${id}) to ${classId}.`, "success");
    });
  }

  // ---------- Init ----------
  initData();
  populateClassSelects();
  recordDateEl.value = getTodayISO();
  bindEvents();

  const session = getSession();
  if (session) {
    showApp(session);
  } else {
    showLogin();
  }
})();
