-- VoltSpec — SQLite schema
-- Entities: organizations, sub_organizations (branches), departments,
--           managers, jobs, employees, clients, users, accounts

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- 1. organizations — المؤسسات الرئيسية
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS organizations (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    name                 TEXT NOT NULL UNIQUE,
    head_office_location TEXT,
    phone                TEXT,
    email                TEXT,
    created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 2. sub_organizations — الفروع التابعة للمؤسسة الرئيسية
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sub_organizations (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    organization_id INTEGER NOT NULL
                    REFERENCES organizations(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    branch_location TEXT,
    phone           TEXT,
    is_active       INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),

    UNIQUE (organization_id, name)
);

-- ---------------------------------------------------------------------------
-- 3. departments — الأقسام داخل كل فرع
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS departments (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    sub_organization_id INTEGER NOT NULL
                        REFERENCES sub_organizations(id) ON DELETE CASCADE,
    name                TEXT NOT NULL,
    created_at          TEXT NOT NULL DEFAULT (datetime('now')),

    UNIQUE (sub_organization_id, name)
);

-- ---------------------------------------------------------------------------
-- 4. jobs — الوظائف / المسميات الوظيفية
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jobs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 5. managers — المديرون (كيان مستقل)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS managers (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name     TEXT NOT NULL,
    email         TEXT UNIQUE,
    phone         TEXT,
    department_id INTEGER
                  REFERENCES departments(id) ON DELETE SET NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 6. employees — الموظفون
--    كل موظف مرتبط بفرع + قسم + مدير + وظيفة
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name           TEXT NOT NULL,
    email               TEXT UNIQUE,
    phone               TEXT,
    hire_date           TEXT,
    salary              REAL,
    is_active           INTEGER NOT NULL DEFAULT 1,
    sub_organization_id INTEGER
                        REFERENCES sub_organizations(id) ON DELETE SET NULL,
    department_id       INTEGER
                        REFERENCES departments(id) ON DELETE SET NULL,
    manager_id          INTEGER
                        REFERENCES managers(id) ON DELETE SET NULL,
    job_id              INTEGER
                        REFERENCES jobs(id) ON DELETE SET NULL,
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 7. clients — العملاء
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clients (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    company_name  TEXT NOT NULL,
    contact_name  TEXT,
    email         TEXT UNIQUE,
    phone         TEXT,
    address       TEXT,
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 8. users — مستخدمو النظام (مرتبط اختيارياً بموظف)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT NOT NULL UNIQUE,
    email       TEXT UNIQUE,
    full_name   TEXT,
    role        TEXT NOT NULL DEFAULT 'employee'
                CHECK (role IN ('admin', 'manager', 'employee')),
    employee_id INTEGER UNIQUE
                REFERENCES employees(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 9. accounts — حسابات الدخول / التسجيل (كل مستخدم له حساب دخول)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS accounts (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL UNIQUE
                   REFERENCES users(id) ON DELETE CASCADE,
    password_hash  TEXT NOT NULL,
    account_status TEXT NOT NULL DEFAULT 'active'
                   CHECK (account_status IN ('active', 'suspended', 'locked')),
    last_login_at  TEXT,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Indexes for the joins we will actually run
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_sub_org_organization
    ON sub_organizations(organization_id);

CREATE INDEX IF NOT EXISTS idx_departments_sub_org
    ON departments(sub_organization_id);

CREATE INDEX IF NOT EXISTS idx_managers_department
    ON managers(department_id);

CREATE INDEX IF NOT EXISTS idx_employees_sub_org  ON employees(sub_organization_id);
CREATE INDEX IF NOT EXISTS idx_employees_department ON employees(department_id);
CREATE INDEX IF NOT EXISTS idx_employees_manager    ON employees(manager_id);
CREATE INDEX IF NOT EXISTS idx_employees_job        ON employees(job_id);

CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);
