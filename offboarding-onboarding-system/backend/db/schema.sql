CREATE DATABASE IF NOT EXISTS bt_offboarding CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE bt_offboarding;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS activity_logs;
DROP TABLE IF EXISTS offboarding_items;
DROP TABLE IF EXISTS onboarding_requests;
DROP TABLE IF EXISTS announcements;
DROP TABLE IF EXISTS employees;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  username VARCHAR(100) NOT NULL UNIQUE,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'helpdesk', 'network') NOT NULL DEFAULT 'helpdesk',
  location VARCHAR(100) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE employees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  department VARCHAR(100) NOT NULL,
  position VARCHAR(150) NOT NULL,
  location VARCHAR(100) NOT NULL,
  exit_date DATE NOT NULL,
  status ENUM('completed', 'pending', 'missing') NOT NULL DEFAULT 'missing',
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE offboarding_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  item_name VARCHAR(100) NOT NULL,
  item_key VARCHAR(50) NOT NULL,
  status ENUM('completed', 'pending', 'not_received', 'deleted', 'na') NOT NULL DEFAULT 'pending',
  notes TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_offboarding_items_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE announcements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  priority ENUM('low', 'normal', 'high', 'critical') NOT NULL DEFAULT 'normal',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE onboarding_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  department VARCHAR(100) NOT NULL,
  position VARCHAR(150) NOT NULL,
  location VARCHAR(100) NOT NULL,
  requested_by INT NULL,
  requested_by_name VARCHAR(150) NULL,
  network_notified TINYINT(1) NOT NULL DEFAULT 0,
  network_notified_at TIMESTAMP NULL DEFAULT NULL,
  training_status ENUM('pending', 'scheduled', 'completed', 'failed') NOT NULL DEFAULT 'pending',
  training_date DATE NULL,
  training_time TIME NULL,
  training_completed_at DATETIME NULL,
  training_note TEXT NULL,
  training_failure_reason TEXT NULL,
  network_user_id INT NULL,
  network_user_name VARCHAR(150) NULL,
  delivery_status ENUM('locked', 'pending', 'delivered', 'assigned', 'failed') NOT NULL DEFAULT 'locked',
  delivery_note TEXT NULL,
  delivery_failure_reason TEXT NULL,
  helpdesk_user_id INT NULL,
  helpdesk_user_name VARCHAR(150) NULL,
  overall_status ENUM(
    'new',
    'sent_to_network',
    'training_scheduled',
    'training_failed',
    'delivery_pending',
    'delivery_done',
    'assigned',
    'delivery_failed'
  ) NOT NULL DEFAULT 'new',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_onboarding_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_onboarding_network_user FOREIGN KEY (network_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_onboarding_helpdesk_user FOREIGN KEY (helpdesk_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE activity_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NULL,
  employee_name VARCHAR(150) NULL,
  field_name VARCHAR(100) NOT NULL,
  old_value VARCHAR(255) NULL,
  new_value VARCHAR(255) NULL,
  operator_name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_activity_logs_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- NOTE: All sample data removed for privacy. Database is initialized empty.
