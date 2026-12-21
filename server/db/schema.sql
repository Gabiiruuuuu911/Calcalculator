-- CalCalculator schema for MySQL / MariaDB (InnoDB, utf8mb4).
-- Matches the repository interface in server/repositories (see README.md there).
-- Not connected yet: the app currently runs on the JSON driver.

CREATE TABLE IF NOT EXISTS users (
  id            CHAR(36)     NOT NULL,
  email         VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subjects (
  id         CHAR(36)     NOT NULL,
  user_id    CHAR(36)     NOT NULL,
  name       VARCHAR(100) NOT NULL,
  professor  VARCHAR(100) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_subjects_user (user_id),
  CONSTRAINT fk_subjects_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Assessments keep their order through `position`.
CREATE TABLE IF NOT EXISTS assessments (
  id         CHAR(36)     NOT NULL,
  subject_id CHAR(36)     NOT NULL,
  position   INT          NOT NULL DEFAULT 0,
  name       VARCHAR(100) NOT NULL,
  weight     DECIMAL(5,2) NOT NULL,
  score      DECIMAL(8,2) NOT NULL,
  max_score  DECIMAL(8,2) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_assessments_subject (subject_id, position),
  CONSTRAINT fk_assessments_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Deleting a subject unassigns its tasks (subject_id -> NULL; the API maps NULL to '').
CREATE TABLE IF NOT EXISTS tasks (
  id           CHAR(36)     NOT NULL,
  user_id      CHAR(36)     NOT NULL,
  subject_id   CHAR(36)     NULL,
  title        VARCHAR(100) NOT NULL,
  description  TEXT         NULL,
  type         VARCHAR(20)  NOT NULL,
  due_date     DATE         NOT NULL,
  due_time     TIME         NULL,
  completed    BOOLEAN      NOT NULL DEFAULT FALSE,
  completed_at DATETIME(3)  NULL,
  created_at   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_tasks_user_due (user_id, due_date),
  KEY idx_tasks_subject (subject_id),
  CONSTRAINT fk_tasks_user    FOREIGN KEY (user_id)    REFERENCES users (id)    ON DELETE CASCADE,
  CONSTRAINT fk_tasks_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Deleting a subject deletes its goals. The GWA goal has subject_id NULL.
-- UNIQUE(user_id, subject_id) enforces one goal per subject (NULLs do not collide, so
-- "at most one GWA goal" is not enforced, matching current behaviour).
CREATE TABLE IF NOT EXISTS goals (
  id         CHAR(36)             NOT NULL,
  user_id    CHAR(36)             NOT NULL,
  subject_id CHAR(36)             NULL,
  type       ENUM('gwa','subject') NOT NULL,
  target     DECIMAL(4,2)         NOT NULL,
  created_at TIMESTAMP(3)         NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_goals_user_subject (user_id, subject_id),
  KEY idx_goals_subject (subject_id),
  CONSTRAINT fk_goals_user    FOREIGN KEY (user_id)    REFERENCES users (id)    ON DELETE CASCADE,
  CONSTRAINT fk_goals_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Only the SHA-256 hash of the emailed token is stored.
CREATE TABLE IF NOT EXISTS password_resets (
  id         CHAR(36)  NOT NULL,
  user_id    CHAR(36)  NOT NULL,
  token_hash CHAR(64)  NOT NULL,
  expires_at DATETIME  NOT NULL,
  used_at    DATETIME  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_resets_token (token_hash),
  KEY idx_resets_user (user_id),
  CONSTRAINT fk_resets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
