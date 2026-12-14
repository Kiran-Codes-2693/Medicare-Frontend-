-- PostgreSQL schema for the Medicare Medicine Management System.
-- Store an application-generated password hash in password_hash; never store
-- plaintext passwords.

CREATE TABLE IF NOT EXISTS users (
    username       VARCHAR(50) PRIMARY KEY,
    password_hash  TEXT NOT NULL,
    age            SMALLINT,
    contact        VARCHAR(30),
    email          VARCHAR(254),
    disease        TEXT,
    name           VARCHAR(120),
    role           VARCHAR(10) NOT NULL DEFAULT 'Patient',
    CONSTRAINT users_role_check
        CHECK (role IN ('Patient', 'Admin')),
    CONSTRAINT users_age_check
        CHECK (age IS NULL OR age BETWEEN 1 AND 120),
    CONSTRAINT users_patient_profile_check
        CHECK (
            role = 'Admin'
            OR (age IS NOT NULL AND contact IS NOT NULL AND email IS NOT NULL
                AND name IS NOT NULL)
        )
);

CREATE TABLE IF NOT EXISTS medicines (
    medicine_id       VARCHAR(50) PRIMARY KEY,
    username          VARCHAR(50) NOT NULL,
    medicine_name     VARCHAR(160) NOT NULL,
    dosage            VARCHAR(100) NOT NULL,
    frequency         VARCHAR(100) NOT NULL,
    start_date        DATE NOT NULL,
    end_date          DATE,
    scheduling_time        TIME,
    second_scheduling_time TIME,
    third_scheduling_time  TIME,
    instructions           TEXT,
    CONSTRAINT medicines_user_fk
        FOREIGN KEY (username) REFERENCES users (username)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT medicines_dates_check
        CHECK (end_date IS NULL OR end_date >= start_date),
    CONSTRAINT medicines_user_id_unique
        UNIQUE (username, medicine_id),
    CONSTRAINT medicines_frequency_check
        CHECK (frequency IN ('Once daily', 'Twice daily', 'Three times daily', 'As needed')),
    CONSTRAINT medicines_dose_schedule_check
        CHECK (
            (frequency = 'Once daily'
                AND scheduling_time IS NOT NULL
                AND second_scheduling_time IS NULL
                AND third_scheduling_time IS NULL)
            OR (frequency = 'Twice daily'
                AND scheduling_time IS NOT NULL
                AND second_scheduling_time IS NOT NULL
                AND third_scheduling_time IS NULL
                AND scheduling_time <> second_scheduling_time)
            OR (frequency = 'Three times daily'
                AND scheduling_time IS NOT NULL
                AND second_scheduling_time IS NOT NULL
                AND third_scheduling_time IS NOT NULL
                AND scheduling_time <> second_scheduling_time
                AND scheduling_time <> third_scheduling_time
                AND second_scheduling_time <> third_scheduling_time)
            OR (frequency = 'As needed'
                AND scheduling_time IS NULL
                AND second_scheduling_time IS NULL
                AND third_scheduling_time IS NULL)
        )
);

DO $$
BEGIN
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'medicines'
              AND column_name = 'is_active'
        ) THEN
            EXECUTE $update$
                UPDATE medicines
                SET end_date = CASE
                    WHEN start_date < CURRENT_DATE THEN CURRENT_DATE - 1
                    ELSE start_date
                END
                WHERE is_active = FALSE
                  AND (end_date IS NULL OR end_date >= CURRENT_DATE)
            $update$;
        END IF;
END;
$$;

ALTER TABLE medicines
    DROP COLUMN IF EXISTS time,
    DROP COLUMN IF EXISTS is_active,
    ADD COLUMN IF NOT EXISTS second_scheduling_time TIME,
    ADD COLUMN IF NOT EXISTS third_scheduling_time TIME,
    ADD COLUMN IF NOT EXISTS instructions TEXT;

UPDATE medicines
SET frequency = 'Once daily'
WHERE frequency = 'Other';

UPDATE medicines
SET scheduling_time = TIME '08:00'
WHERE frequency IN ('Once daily', 'Twice daily', 'Three times daily')
  AND scheduling_time IS NULL;

UPDATE medicines
SET second_scheduling_time = (scheduling_time + INTERVAL '12 hours')::TIME
WHERE frequency = 'Twice daily'
  AND second_scheduling_time IS NULL;

UPDATE medicines
SET second_scheduling_time = (scheduling_time + INTERVAL '8 hours')::TIME,
    third_scheduling_time = (scheduling_time + INTERVAL '16 hours')::TIME
WHERE frequency = 'Three times daily'
  AND (second_scheduling_time IS NULL OR third_scheduling_time IS NULL);

UPDATE medicines
SET scheduling_time = NULL,
    second_scheduling_time = NULL,
    third_scheduling_time = NULL
WHERE frequency = 'As needed';

ALTER TABLE medicines
    DROP CONSTRAINT IF EXISTS medicines_frequency_check,
    DROP CONSTRAINT IF EXISTS medicines_dose_schedule_check;

ALTER TABLE medicines
    ADD CONSTRAINT medicines_frequency_check
        CHECK (frequency IN ('Once daily', 'Twice daily', 'Three times daily', 'As needed')),
    ADD CONSTRAINT medicines_dose_schedule_check
        CHECK (
            (frequency = 'Once daily'
                AND scheduling_time IS NOT NULL
                AND second_scheduling_time IS NULL
                AND third_scheduling_time IS NULL)
            OR (frequency = 'Twice daily'
                AND scheduling_time IS NOT NULL
                AND second_scheduling_time IS NOT NULL
                AND third_scheduling_time IS NULL
                AND scheduling_time <> second_scheduling_time)
            OR (frequency = 'Three times daily'
                AND scheduling_time IS NOT NULL
                AND second_scheduling_time IS NOT NULL
                AND third_scheduling_time IS NOT NULL
                AND scheduling_time <> second_scheduling_time
                AND scheduling_time <> third_scheduling_time
                AND second_scheduling_time <> third_scheduling_time)
            OR (frequency = 'As needed'
                AND scheduling_time IS NULL
                AND second_scheduling_time IS NULL
                AND third_scheduling_time IS NULL)
        );

CREATE TABLE IF NOT EXISTS alarms (
    alarm_id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    medicine_id       VARCHAR(50) NOT NULL,
    medicine_name     VARCHAR(160) NOT NULL,
    username          VARCHAR(50) NOT NULL,
    alarm_date        DATE NOT NULL,
    scheduled_time    TIME NOT NULL,
    status            VARCHAR(10) NOT NULL DEFAULT 'Due',
    CONSTRAINT alarms_status_check
        CHECK (status IN ('Due', 'Taken', 'Missed')),
    CONSTRAINT alarms_medicine_owner_fk
        FOREIGN KEY (username, medicine_id)
        REFERENCES medicines (username, medicine_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT alarms_username_fk
        FOREIGN KEY (username) REFERENCES users (username)
        ON UPDATE CASCADE ON DELETE CASCADE
);

ALTER TABLE alarms
        DROP COLUMN IF EXISTS time;

ALTER TABLE alarms
    DROP CONSTRAINT IF EXISTS alarms_status_check;

ALTER TABLE alarms
    ADD CONSTRAINT alarms_status_check
    CHECK (status IN ('Due', 'Taken', 'Missed'));

CREATE INDEX IF NOT EXISTS medicines_username_idx
    ON medicines (username);

CREATE INDEX IF NOT EXISTS medicines_name_idx
    ON medicines (medicine_name);

CREATE INDEX IF NOT EXISTS alarms_user_date_time_idx
    ON alarms (username, alarm_date, scheduled_time);

CREATE INDEX IF NOT EXISTS alarms_medicine_idx
    ON alarms (medicine_id);
