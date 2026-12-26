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
    id                     INTEGER PRIMARY KEY AUTOINCREMENT,
    username               TEXT NOT NULL UNIQUE,
    email                  TEXT UNIQUE,
    full_name              TEXT,
    phone                  TEXT,
    department             TEXT,
    engineering_license_id TEXT,
    role                   TEXT NOT NULL DEFAULT 'employee'
                           CHECK (role IN ('admin', 'manager', 'employee')),
    employee_id            INTEGER UNIQUE
                           REFERENCES employees(id) ON DELETE SET NULL,
    created_at             TEXT NOT NULL DEFAULT (datetime('now'))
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
-- 10. auth_sessions — جلسات المصادقة والتوكنات الحقيقية
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_sessions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL
                REFERENCES users(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    expires_at  TEXT NOT NULL,
    revoked_at  TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 11. projects — مشاريع المحولات الهندسية
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
    id                    TEXT PRIMARY KEY,
    project_number        TEXT NOT NULL UNIQUE,
    name                  TEXT NOT NULL,
    technical_scope       TEXT NOT NULL,
    client                TEXT NOT NULL,
    standard              TEXT NOT NULL DEFAULT 'IEC 60076',
    transformer_type      TEXT NOT NULL DEFAULT 'Power Transformer',
    voltage               TEXT NOT NULL DEFAULT '66/11 kV',
    phase                 TEXT NOT NULL DEFAULT '3 Phase',
    cooling               TEXT NOT NULL DEFAULT 'ONAN/ONAF',
    power_rating          TEXT NOT NULL DEFAULT '15 MVA',
    current_stage         TEXT NOT NULL DEFAULT 'Engineering',
    progress              INTEGER NOT NULL DEFAULT 0,
    validation_percentage INTEGER NOT NULL DEFAULT 0,
    estimated_cost_egp    REAL NOT NULL DEFAULT 0,
    copper_impact         TEXT NOT NULL DEFAULT '+0.0% if copper +10%',
    bom_items             INTEGER NOT NULL DEFAULT 0,
    bom_auto_match        INTEGER NOT NULL DEFAULT 0,
    supplier_review_count INTEGER NOT NULL DEFAULT 0,
    design_validated      INTEGER NOT NULL DEFAULT 0,
    status                TEXT NOT NULL DEFAULT 'In Progress'
                          CHECK (status IN ('In Progress', 'Under Review', 'On Track', 'On Hold', 'Completed')),
    status_group          TEXT NOT NULL DEFAULT 'In Progress'
                          CHECK (status_group IN ('In Progress', 'Under Review', 'On Hold', 'Completed')),
    tags_json             TEXT NOT NULL DEFAULT '[]',
    description           TEXT NOT NULL DEFAULT '',
    owner_user_id         INTEGER NOT NULL
                          REFERENCES users(id) ON DELETE CASCADE,
    created_at            TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at            TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 12. project_documents — المستندات المرفوعة لكل مشروع
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS project_documents (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id  TEXT NOT NULL
                REFERENCES projects(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    file_type   TEXT NOT NULL DEFAULT 'pdf',
    file_size   INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'parsed'
                CHECK (status IN ('parsed', 'processing', 'low-confidence', 'failed', 'queued')),
    detail      TEXT NOT NULL DEFAULT '',
    progress    INTEGER NOT NULL DEFAULT 100,
    uploaded_by INTEGER
                REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 13. project_requirements — المتطلبات الفنية المستخرجة لكل مشروع
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS project_requirements (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id     TEXT NOT NULL
                   REFERENCES projects(id) ON DELETE CASCADE,
    req_code       TEXT NOT NULL,
    requirement    TEXT NOT NULL,
    customer_value TEXT NOT NULL DEFAULT '',
    design_value   TEXT NOT NULL DEFAULT '',
    source_page    INTEGER NOT NULL DEFAULT 1,
    status         TEXT NOT NULL DEFAULT 'Met'
                   CHECK (status IN ('Met', 'Missing', 'Issue')),
    comments_json  TEXT NOT NULL DEFAULT '[]',
    updated_at     TEXT NOT NULL DEFAULT (datetime('now')),

    UNIQUE (project_id, req_code)
);

-- ---------------------------------------------------------------------------
-- 14. project_activities — سجل الأنشطة الحقيقية
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS project_activities (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id  TEXT
                REFERENCES projects(id) ON DELETE SET NULL,
    user_id     INTEGER
                REFERENCES users(id) ON DELETE SET NULL,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color       TEXT NOT NULL DEFAULT '#60a5fa',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 15. ai_messages — سجل محادثات المساعد الذكي
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL
               REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT
               REFERENCES projects(id) ON DELETE SET NULL,
    question   TEXT NOT NULL,
    answer     TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
CREATE INDEX IF NOT EXISTS idx_auth_sessions_token ON auth_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_project_documents_project ON project_documents(project_id);
CREATE INDEX IF NOT EXISTS idx_project_requirements_project ON project_requirements(project_id);
CREATE INDEX IF NOT EXISTS idx_project_activities_user ON project_activities(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_user ON ai_messages(user_id);
