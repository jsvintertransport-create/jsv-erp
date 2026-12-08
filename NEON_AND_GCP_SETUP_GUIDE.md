# คู่มือติดตั้งเฟส 1: Neon PostgreSQL (`jsv-erp-db`) + Google Cloud Run (ฟรี ฿0/เดือน)

## ขั้นตอนที่ 1: รัน `schema.sql` บน Neon PostgreSQL (`jsv-erp-db`)
1. เข้า [Neon Console](https://console.neon.tech) → เลือกโปรเจกต์ **`jsv-erp-db` (Singapore)**
2. ไปที่เมนู **SQL Editor** ด้านซ้าย
3. เปิดไฟล์ `schema.sql` คัดลอกโค้ดทั้งหมดมาวาง แล้วกดปุ่ม **Run**
4. ตรวจสอบว่าตารางและ Views ถูกสร้างครบด้วยคำสั่งนี้ใน SQL Editor:
```sql
SELECT table_type, table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_type, table_name;
```
> คุณจะเห็นตารางครบทั้ง 6 โมดูล (28 ตาราง) + 3 Views (`v_wms_stock_availability`, `v_ar_aging`, `v_cashflow_forecast_summary`) และข้อมูลตั้งต้น `WH-01/02/03` + แกนมาตรฐาน 6 รุ่น

5. ไปที่ **Connection Details** → คัดลอก **Pooled connection string** (`postgresql://...?sslmode=require`) เก็บไว้ใส่ใน Cloud Run Environment Variable ชื่อ `DATABASE_URL`

---

## ขั้นตอนที่ 2: ตั้งค่า Google Cloud Run (Always Free Tier — ฿0/เดือน)
1. เข้า [Google Cloud Console](https://console.cloud.google.com) → สร้างโปรเจกต์ใหม่ชื่อ **`jsv-erp`**
2. เปิดใช้งาน API 2 ตัว:
   - **Cloud Run Admin API**
   - **Cloud Build API** (สำหรับเชื่อม Deploy อัตโนมัติจาก GitHub `jsv-erp`)
3. ไปที่ **Billing → Budgets & alerts** → ตั้งเตือนงบที่ **`$1` (35 บาท)** เพื่อความสบายใจ
4. ไปที่ **Cloud Run → Create Service**:
   - เลือก **Continuously deploy from a repository (GitHub)** → เชื่อม Repo **`jsv-erp`** (branch `main`)
   - **Region (สำคัญสำหรับสายฟรี):** เลือก **`us-central1`** (อยู่ในสิทธิ์ Always Free 2 ล้าน requests/เดือน)
   - **Authentication:** Allow unauthenticated invocations (หน้าเว็บล็อกอินด้วยระบบ JWT/Session ของแอปเอง)
   - **Scaling:** ตั้ง **Minimum instances = `0`** (พักเครื่องอัตโนมัติไม่กินโควต้า) และ **Maximum instances = `1`** (กันงบบาน)
   - **Variables & Secrets:** เพิ่ม `DATABASE_URL` = Connection String จาก Neon ข้อ 1.5
5. กด **Create** → รอ Build ประมาณ 2 นาที จะได้ URL `https://jsv-erp-xxxx.run.app` พร้อม HTTPS ฟรีทันที!
