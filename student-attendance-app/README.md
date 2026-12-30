# RollCall — Student Attendance App

A simple client-side student attendance web app built with plain HTML, CSS, and JavaScript. Data is stored in your browser's `localStorage` so there is no setup or backend required.

## Features

1. **Login Page** — Sign in with the demo instructor account (includes validation, show/hide password toggle, session persistence, and sign out).
2. **Record Attendance** — Choose a class and date, mark students **Present**, **Late**, or **Absent**, add optional notes, mark all present in one click, add new students, and save.
3. **View Attendance** — Filter records by class, date range, status, or search term; switch between **Attendance Log** (with Edit shortcut) and **Student Summary** (with attendance rate bars); and export filtered records to **CSV**.

## Demo Login

- **Email:** `teacher@school.edu`
- **Password:** `attend123`

> Note: Authentication is for local demo purposes only and runs entirely in the browser.

## Run Locally

Open [index.html](index.html) directly in any modern browser, or serve the folder locally:

```powershell
python -m http.server 8000
```

Then visit `http://localhost:8000`.
