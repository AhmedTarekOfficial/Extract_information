# Extract Information — SWEDEC AI / VoltSpec

An AI-powered platform for **transformer engineering**. It has two parts:

| Part | Technology | Folder | Runs on |
|------|------------|--------|---------|
| **Backend API** | Python, FastAPI, SQLite, LangChain | `src/` | http://127.0.0.1:8000 |
| **Frontend website** | React, Vite, Three.js (3D) | `src/ELSEWEDY-ELECTRIC-main/` | http://localhost:5173 |

You need to run **both** parts at the same time (in two terminal windows).

---

## 1. What you need first

Install these programs before you start:

| Program | Version | Download |
|---------|---------|----------|
| **Python** | 3.12 or newer | https://www.python.org/downloads/ |
| **Node.js** | 20 or newer (includes `npm`) | https://nodejs.org/ |
| **Git** | any | https://git-scm.com/downloads |

> **Windows users:** when you install Python, tick the box **"Add Python to PATH"**.

Check that everything is installed. Open a terminal and type:

```bash
python --version     # on Linux you may need: python3 --version
node --version
npm --version
git --version
```

---

## 2. Download the project

```bash
git clone https://github.com/AhmedTarekOfficial/Extract_information.git
cd Extract_information
```

---

## 3. Run the Backend (API)

Do this in **Terminal 1**, inside the project folder.

### On Linux / macOS

```bash
# 1. Create a virtual environment (only the first time)
python3 -m venv venv

# 2. Turn it on
source venv/bin/activate

# 3. Install the Python packages (only the first time)
pip install -r requirements.txt

# 4. Create the database (only the first time)
python db/init_db.py

# 5. Start the API
uvicorn src.main:app --reload
```

### On Windows (PowerShell or Command Prompt)

```powershell
# 1. Create a virtual environment (only the first time)
python -m venv venv

# 2. Turn it on
#    PowerShell:
venv\Scripts\Activate.ps1
#    Command Prompt (cmd):
venv\Scripts\activate.bat

# 3. Install the Python packages (only the first time)
pip install -r requirements.txt

# 4. Create the database (only the first time)
python db\init_db.py

# 5. Start the API
uvicorn src.main:app --reload
```

> **PowerShell error "running scripts is disabled"?** Run this once, then try step 2 again:
> `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`

When it works you will see `Uvicorn running on http://127.0.0.1:8000`.

- API health check: http://127.0.0.1:8000
- Interactive API docs: http://127.0.0.1:8000/docs

**Keep this terminal open.**

---

## 4. Run the Frontend (website)

Open a **new terminal (Terminal 2)**. The commands are the **same on Windows and Linux**:

```bash
cd src/ELSEWEDY-ELECTRIC-main

# Install packages (only the first time)
npm install

# Start the website
npm run dev
```

Now open **http://localhost:5173** in your browser.

> On Windows you can also write the path with a backslash: `cd src\ELSEWEDY-ELECTRIC-main`

---

## 5. Daily use (after the first setup)

You only need these steps every time:

| | Linux / macOS | Windows |
|---|---|---|
| **Terminal 1** (backend) | `source venv/bin/activate`<br>`uvicorn src.main:app --reload` | `venv\Scripts\activate`<br>`uvicorn src.main:app --reload` |
| **Terminal 2** (frontend) | `cd src/ELSEWEDY-ELECTRIC-main`<br>`npm run dev` | `cd src\ELSEWEDY-ELECTRIC-main`<br>`npm run dev` |

To stop a server press **Ctrl + C** in its terminal.

---

## 6. Try it out

1. Open http://localhost:5173
2. Click **Sign Up** and create an account.
   The password needs **8+ characters, one uppercase letter, one lowercase letter and one number** (example: `Password123`).
3. Sign in and explore the 3D dashboard.

---

## 7. Project structure

```
Extract_information/
├── db/
│   ├── schema.sql            # Database tables
│   ├── init_db.py            # Creates db/voltspec.db (works on Windows & Linux)
│   └── db.sh                 # Optional: Docker-based SQLite helper (Linux)
├── src/
│   ├── main.py               # FastAPI app entry point
│   ├── database.py           # SQLite connection helper
│   ├── routes/               # API endpoints (auth, clients, users, files...)
│   ├── agentic_system/
│   │   └── knowledge/
│   │       ├── chunking.py   # Splits books into 400-token chunks (60 overlap)
│   │       └── books/        # Put your PDF / TXT books here (not in Git)
│   └── ELSEWEDY-ELECTRIC-main/   # React + Vite + Three.js frontend
└── requirements.txt          # Python packages
```

---

## 8. Book chunking (optional)

Put a book (`.pdf`, `.txt` or `.md`) inside `src/agentic_system/knowledge/books/`, then (with the virtual environment turned on):

```python
from src.agentic_system.knowledge.chunking import chunk_book_file

chunks = chunk_book_file("src/agentic_system/knowledge/books/my_book.pdf")
print(len(chunks), "chunks")
```

Quick test: `python src/agentic_system/knowledge/chunking.py`

---

## 9. Common problems

| Problem | Fix |
|---------|-----|
| `python: command not found` (Linux) | Use `python3` instead of `python`. |
| `'python' is not recognized` (Windows) | Reinstall Python and tick **"Add Python to PATH"**. |
| `uvicorn: command not found` | Turn on the virtual environment first (step 3.2). |
| `sqlite3.OperationalError: no such table` | Create the database: `python db/init_db.py` |
| Website says **"Can't reach the server"** | The backend is not running. Start it in Terminal 1. |
| Port 8000 or 5173 is already in use | Close the other program that is using the port, then start the server again. |
| `npm install` fails | Make sure Node.js is version 20+ (`node --version`). |
