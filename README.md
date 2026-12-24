# Quà này của ai?

Trò chơi ghép cặp trao quà Giáng Sinh của Mindlab.ai. Tối đa 18 người trả lời 5 câu hỏi hơi vô tri, rồi từng cặp bước ra từ hộp quà trên màn hình lớn. Lẻ người thì có một nhóm ba trao quà vòng tròn.

| Trang | Ai dùng |
|---|---|
| `/` | Người chơi, trên điện thoại |
| `/admin` | MC, để riêng trên laptop |
| `/stage` | Tivi hoặc máy chiếu, chỉ tài khoản MC mở được |

Chỉ email @athena.studio có trong danh sách sự kiện mới vào được, và chỉ bằng đăng nhập Google.

## Chạy thử trên máy

Cần Node 22.18 trở lên.

```
npm install
npm run demo
```

Bản diễn tập dùng 20 tên giả, không cần Google. Bấm nhãn **DIỄN TẬP** ở góc trái để nhập vai, tạo bài giả hoặc bắt đầu lại. Mở nhiều tab thì mỗi tab đóng một vai.

## Triển khai

- [Cấu hình Firebase và Vercel](docs/CAU-HINH-GOOGLE.md)
- [Hướng dẫn MC một trang](docs/HUONG-DAN-MC.md)
- [Báo cáo kiểm thử](docs/BAO-CAO-KIEM-THU.md)

Lượt chơi mới thì đổi `EVENT_ID` sang mã khác rồi Redeploy. Lượt cũ giữ nguyên, không bị ghi đè.

## Danh sách và ảnh thật

Để trong `private/`. Thư mục này đã nằm trong `.gitignore`, đừng đưa lên GitHub. Tệp CSV theo mẫu [docs/mau-danh-sach.csv](docs/mau-danh-sach.csv).

## Thay thân nhân vật

Chép đè ảnh PNG 1024×1024 nền trong suốt vào `public/bodies/`, giữ đúng tên: `santa`, `elf`, `deer`, `snow`, `cookie`, `polar`. Muốn dựng lại bản tự vẽ thì chạy `npm run art`.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run demo` | Bản diễn tập với dữ liệu giả |
| `npm run lint`, `npm run typecheck`, `npm test` | Kiểm tra mã và test tự động |
| `npm run build`, `npm start` | Bản production |
| `npm run purge -- --event <mã>` | Xem trước rồi xóa dữ liệu cá nhân quá hạn |
| `node scripts/smoke-demo.mjs` | Chạy trọn một lượt bằng trình duyệt trên bản diễn tập |
| `node scripts/check-emulator.mjs` | Chạy trọn một lượt trên bản production với Firebase Emulator |

## Cấu trúc

- `lib/domain`: luật chơi thuần, gồm thuật toán ghép `match.mjs`
- `lib/content`: câu hỏi và lời dẫn, chỉ ở phía server
- `lib/store`: kho dữ liệu, một interface cho cả bộ nhớ (diễn tập) và Firestore (bản thật)
- `lib/server`: quyền truy cập và nghiệp vụ
- `lib/demo`, `*.demo.ts`: công cụ diễn tập, bị loại khỏi bản production lúc build
- `components`, `styles`: giao diện
- `art`: mã vẽ nhân vật và đạo cụ vải nỉ

## Khác với PRD

- Chơi được từ 4 đến 18 người. Lẻ người thì có đúng một nhóm ba: A tặng B, B tặng C, C tặng A.
- Người vắng tự động 0 điểm, và MC chơi lại từ đầu được. Chi tiết trong báo cáo kiểm thử.
- Có thêm `POST /admin/present` để đánh dấu có mặt nhiều người một lúc, và `GET /api/cron/purge` cho lịch xóa hằng ngày.
- Không đặt `FIREBASE_STORAGE_BUCKET` thì ảnh lưu trong Firestore, để chạy được trên gói Firebase miễn phí.
- `overrides` trong `package.json` giữ `jose` ở bản 4. Bản 6 làm `firebase-admin` không khởi động được trên Vercel.
