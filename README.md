# SỢI STORE (`soistore.id.vn`) — Commercial E-Commerce & Operations Platform

Nền tảng bán hàng thời trang streetwear trực tuyến và vận hành nội bộ toàn diện cho **SỢI STORE** (`https://soistore.id.vn`), xây dựng theo kiến trúc **Full-Stack TypeScript (React 19 + Vite + Express + Cloud Firestore + WebSocket + Resend Email)**.

---

## 1. Tính năng nổi bật

- **Storefront & Thương mại điện tử** (`/`):
  - 5 giao diện thương hiệu (Zero-FOUC SSR theme injection), bộ lọc sản phẩm, giỏ hàng đồng bộ Firestore.
  - **Thanh tiến độ Freeship & Combo Upsell** trong giỏ hàng (*Mua thêm X₫ để được Freeship* + gợi ý *Mua từ 2 áo giảm thêm 10%*, mốc cấu hình linh hoạt trong `/admin`).
  - **Gợi ý chọn Size tự động (Size Recommender)** ngay trên trang chi tiết sản phẩm theo chiều cao (cm), cân nặng (kg) và gu mặc (*Vừa người / Thoải mái / Oversize*).
  - **Tích điểm & Hạng thành viên** tự động phân hạng theo tổng chi tiêu đơn hoàn thành trên Firestore (*Member / Silver ≥ 1.000.000₫ / Gold ≥ 3.000.000₫*).
  - Thanh toán VietQR (PayOS / SePay / Casso webhook đối soát tự động), chuyển khoản ngân hàng thứ 2, thẻ và COD.
- **Hệ thống Email tự động & bấm tay qua Resend (`donhang@soistore.id.vn`)**:
  - Một template HTML nhận diện thương hiệu SỢI STORE dùng chung (logo, bảng chi tiết áo/size/màu/giá, nút CTA, hotline, Zalo, chính sách đổi trả 7 ngày).
  - Tự động gửi khi Admin chuyển trạng thái **Xác nhận đơn (`confirmed`)**, **Bàn giao ĐVVC (`shipping` + mã vận đơn & link tra cứu)**, **Hoàn thành (`delivered` + hướng dẫn bảo quản cotton 250–300GSM + voucher tri ân 10% hạn 30 ngày)**, **Duyệt đổi trả/đổi size**, và **Hủy đơn hàng**.
  - Gửi tay **Nhắc thanh toán QR**, **Gửi mail báo có hàng / Gửi hàng loạt** cho khách chờ Restock Alerts (kèm ảnh áo, size, giá).
  - Lưu mảng `emailLogs` trong từng đơn hàng trên Firestore để chống gửi trùng (idempotency), xem lịch sử và bấm **Gửi lại** trong `/admin`.
- **Cổng vận hành đa ứng dụng (4 PWA độc lập)**:
  - **Admin Portal (`/admin`)**: Quản lý đơn hàng, tồn kho theo biến thể Màu × Size, CRM khách hàng & hạng thành viên, chi phí & lợi nhuận ròng, POS bán tại quầy, chiến dịch Email/Restock, nhân sự & lương.
  - **In phiếu đóng gói & Tem giao hàng khổ A6 (100×150mm)**: Hỗ trợ in đơn lẻ và in hàng loạt trên cả `/admin` và `/staff` với mã QR đối soát và hiển thị rõ tiền COD hoặc `ĐÃ THANH TOÁN - THU 0Đ`.
  - **Staff Portal (`/staff`)**: Soạn hàng, quét QR, chụp ảnh bằng chứng đóng gói, in phiếu A6, POS và xử lý đổi trả.
  - **Chấm công GPS/QR (`/chamcong`)** và **Cổng CTV / KOL Affiliate (`/kol`)**.

---

## 2. Kiến trúc & Cấu trúc thư mục

```text
├── server.ts                       # Express + HTTP + WebSocket entry point (< 200 dòng)
├── server/
│   ├── config/
│   │   └── env.ts                  # Đọc & chuẩn hóa tập trung toàn bộ biến môi trường
│   ├── middleware/
│   │   ├── authGuard.ts            # Xác thực Firebase Auth, HR employee & passcode gate
│   │   ├── errorHandler.ts         # Global error handler chuẩn hóa { success, data, error }
│   │   ├── logger.ts               # Structured JSON request logger
│   │   └── rateLimiter.ts          # Rate limiter chống spam / brute-force
│   ├── repositories/
│   │   ├── firestoreRepository.ts  # Kết nối Firebase Admin SDK & Firestore persistence
│   │   └── orderRepository.ts      # Truy xuất đơn hàng, guest orders & emailLogs
│   ├── services/
│   │   ├── emailService.ts         # Resend + Gmail fallback, HTML template & idempotency
│   │   ├── orderService.ts         # Nghiệp vụ đơn hàng, đổi trả & restock alerts
│   │   ├── paymentService.ts       # PayOS / VietQR / SePay / Casso verification
│   │   ├── telegramService.ts      # Cảnh báo đơn hàng tức thời qua Telegram / Webhook
│   │   ├── hrWorkforceService.ts   # Quản trị nhân sự, chấm công GPS/QR & tính lương
│   │   ├── affiliateService.ts     # Hoa hồng CTV / KOL & rút thưởng
│   │   └── realtimeService.ts      # WebSocket broadcast đồng bộ đa thiết bị
│   ├── routes/
│   │   ├── orders.ts               # Public/Guest orders, tracking, RMA, restock signup
│   │   ├── payments.ts             # Payment session & webhook callbacks
│   │   ├── admin.ts                # Admin ops, email logs, manual resend, restock notify
│   │   ├── hr.ts                   # HR & attendance endpoints
│   │   ├── affiliate.ts            # KOL portal & admin affiliate endpoints
│   │   └── spaHtml.ts              # Zero-FOUC SSR HTML & 4 PWA manifests
│   └── types/
│       └── index.ts                # TypeScript DTO & server domain interfaces
├── src/
│   ├── features/
│   │   ├── cart/                   # FreeshipUpsellBanner
│   │   ├── email/                  # OrderEmailPanel, RestockAlertsTable
│   │   ├── loyalty/                # MemberTierCard & MemberTierBadge
│   │   ├── print/                  # A6PackingSlipModal (100×150mm @media print)
│   │   └── size-recommender/       # SizeRecommenderCard
│   ├── components/                 # Storefront, AdminPortal, StaffPortal, POS, Modals
│   ├── contexts/                   # AppContext (Auth, Firestore realtime listeners, Cart)
│   ├── services/
│   │   └── api.ts                  # Typed HTTP client gọi backend API
│   ├── utils/                      # Pure business logic & unit tests (*.test.ts)
│   └── types.ts                    # Shared frontend TypeScript models
├── firestore.rules                 # Cloud Firestore security rules
├── firebase-blueprint.json         # Schema blueprint cho các collection Firestore
├── Dockerfile                      # Multi-stage production container (non-root user)
└── .env.example                    # Mẫu cấu hình biến môi trường phân nhóm
```

---

## 3. Cài đặt & Chạy Local

### Yêu cầu hệ thống
- Node.js `>= 20.x` (khuyến nghị Node `22 LTS`)
- Tài khoản Firebase có bật Cloud Firestore & Firebase Authentication
- (Tùy chọn) Tài khoản [Resend](https://resend.com) đã xác thực tên miền gửi mail (ví dụ `soistore.id.vn`)

### Các bước chạy phát triển
```bash
# 1. Cài đặt dependencies
npm ci

# 2. Tạo file biến môi trường từ mẫu và điền giá trị thực tế
cp .env.example .env

# 3. Khởi chạy server phát triển (Express + Vite middleware trên cổng 3000)
npm run dev
```

Ứng dụng chạy tại `http://localhost:3000`:
- Storefront: `http://localhost:3000/`
- Admin Portal: `http://localhost:3000/admin`
- Staff Portal: `http://localhost:3000/staff`
- Chấm công: `http://localhost:3000/chamcong`
- KOL Portal: `http://localhost:3000/kol`

### Kiểm tra chất lượng & Build Production
```bash
# Kiểm tra TypeScript (0 lỗi)
npm run lint

# Chạy bộ unit tests (logic giỏ hàng, size recommender, member tier, email idempotency)
npx tsx --test src/utils/*.test.ts server/services/emailService.test.ts

# Build Frontend (dist/) + Backend bundle (dist/server.mjs)
npm run build

# Chạy bản production đã build
npm start
```

---

## 4. Biến môi trường chính

Xem chi tiết đầy đủ trong `.env.example`. Các nhóm chính:

| Nhóm | Biến tiêu biểu | Mô tả |
| :--- | :--- | :--- |
| **App** | `APP_URL`, `PORT`, `ADMIN_PORTAL_PASSCODE` | Tên miền công khai (mặc định `https://soistore.id.vn`), cổng chạy, mã khóa phụ `/admin`. |
| **Payment** | `PAYMENT_SECRET`, `PAYOS_*`, `SEPAY_WEBHOOK_TOKEN`, `CASSO_WEBHOOK_TOKEN` | Khóa ký phiên thanh toán & webhook tự động gạch nợ ngân hàng. |
| **Email (Resend)** | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_REPLY_TO` | Gửi email tự động chuẩn nhận diện từ `SỢI STORE <donhang@soistore.id.vn>`. Hỗ trợ fallback Gmail SMTP (`GMAIL_USER`, `GMAIL_APP_PASSWORD`). |
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SHOP_ALERT_WEBHOOK_URL` | Bắn thông báo đơn mới, thanh toán thành công và yêu cầu đổi trả tức thời. |
| **Vận chuyển** | `GHN_API_TOKEN`, `GHN_SHOP_ID`, `GHTK_API_TOKEN`, `VTP_API_TOKEN` | Tích hợp tạo & tra cứu vận đơn trực tiếp. |

---

## 5. Hướng dẫn Deploy Production

### A. Deploy bằng Docker (Khuyến nghị cho VPS / Dedicated Server)
`Dockerfile` sử dụng **multi-stage build** nhẹ và chạy dưới tài khoản **non-root (`node`)**:

```bash
# Build image
docker build -t soistore-app:latest .

# Chạy container trên cổng 3000 với file .env
docker run -d \
  --name soistore \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file .env \
  soistore-app:latest
```

Trên VPS Ubuntu/Debian, cấu hình Reverse Proxy (Nginx / Caddy) trỏ HTTPS `soistore.id.vn` về `http://127.0.0.1:3000` (bật `Upgrade` / `Connection` cho WebSocket `/ws`).

### B. Deploy lên Google Cloud Run
```bash
gcloud run deploy soistore \
  --source . \
  --region asia-southeast1 \
  --port 3000 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,APP_URL=https://soistore.id.vn,RESEND_FROM_EMAIL=SỢI STORE <donhang@soistore.id.vn>,RESEND_REPLY_TO=donhang@soistore.id.vn" \
  --set-secrets "RESEND_API_KEY=RESEND_API_KEY:latest,PAYMENT_SECRET=PAYMENT_SECRET:latest"
```

### C. Bảo mật & Vận hành
- Toàn bộ bí mật thanh toán, Resend API Key và Telegram Token được giữ **100% ở phía server**, không bao giờ lộ ra trình duyệt.
- Các route `/api/admin/*`, gửi email và quản lý nhân sự đều bắt buộc xác thực Firebase ID Token + phân quyền Admin/HR.
- Webhook bên ngoài được kiểm tra chống SSRF (chặn private IP / localhost / metadata endpoints).
- Luôn triển khai `firestore.rules` mới nhất lên dự án Firebase trước khi go-live.
