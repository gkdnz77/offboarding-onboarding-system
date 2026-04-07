# 🚀 Offboarding / Onboarding Management System

This project is a web-based application designed to manage employee **offboarding (exit)** and **onboarding (entry)** processes.

The system is built using **Ruby (Sinatra)** for the backend, **HTML/CSS/JavaScript** for the frontend, and **MariaDB** as the database.

---

## 🧩 Features

### 👤 User Management

* Create / update / delete users
* Role-based authorization (admin, helpdesk, network)
* Login / logout system (session-based)

### 📋 Offboarding

* Employee records
* Department, position, and location tracking
* Task checklist (AD, email, VPN, etc.)
* Progress calculation
* Activity logs

### 🆕 Onboarding

* Training scheduling
* Network & helpdesk workflow management
* SMS notifications
* Email notifications
* Asset delivery / assignment tracking

### 📢 Announcements

* Internal announcement management system

---

## 🛠️ Tech Stack

* **Backend:** Ruby (Sinatra)
* **Database:** MariaDB
* **ORM:** Sequel
* **Frontend:** HTML, CSS, JavaScript
* **Containerization:** Docker & Docker Compose

---

## ⚙️ Installation

### 1. Clone the repository

```bash
git clone https://github.com/gkdnz77/offboarding-onboarding-system
cd offboarding-onboarding-system
```

### 2. Environment Variables (.env)

Create a `.env` file:

```env
PORT=8081

DB_HOST=mariadb
DB_PORT=3306
DB_NAME=app_db
DB_USER=app_user
DB_PASSWORD=change_me

SESSION_SECRET=change_me_to_a_long_random_secret
COOKIE_SECURE=false

SMTP_HOST=smtp.example.com
SMTP_PORT=465
SMTP_USERNAME=user@example.com
SMTP_PASSWORD=your_password

SMS_API_URL=https://api.example.com
SMS_USERNAME=user
SMS_PASSWORD=password
SMS_TRANSMISSION_ID=sample
```

---

### 3. Run with Docker

```bash
docker-compose up --build
```

---

## 🌐 Access

* **Frontend:**
  http://localhost:8081

* **API:**
  http://localhost:8081/api

---

## 📁 Project Structure

```
project/
│
├── backend/
│   ├── server.rb
│   ├── db/
│   │   └── schema.sql
│
├── frontend/
│   ├── index.html
│   ├── app.js
│   └── style.css
│
├── docker-compose.yml
└── .env
```

---

## 🔐 Security Notes

* Do not commit real credentials
* Add `.env` to `.gitignore`
* Use a strong `SESSION_SECRET`
* Set `COOKIE_SECURE=true` in production

---

## 📌 Development Notes

* API endpoints are under `/api/*`
* Uses session-based authentication
* All logs are stored in `activity_logs` table
* Departments are dynamically fetched from the database

---

## 🚧 Future Improvements

* JWT-based authentication
* Role-based UI enhancements
* Dashboard analytics & charts
* Audit log export
* Multi-tenant architecture

---

## 🤝 Contributing

Pull requests are welcome 👍

---

## 📄 License

This project is intended for educational and demonstration purposes.
