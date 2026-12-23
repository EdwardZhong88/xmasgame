# Cấu hình Firebase và Vercel

## 1. Firebase

1. **Authentication → Sign-in method:** bật **Google**. Không bật cách đăng nhập nào khác.
2. **Firestore Database → Create database:** vùng `asia-southeast1` (Singapore), chế độ **production**, giữ tên `(default)`. Vùng không đổi được sau khi tạo.
3. **Firestore → Rules:** dán nội dung `firestore.rules` rồi **Publish**. Mọi lượt đọc ghi đều đi qua server, trình duyệt không được chạm thẳng vào dữ liệu.
4. **Project settings → General → Your apps → Web:** lấy `apiKey`, `authDomain`, `projectId`. Ba giá trị này công khai.
5. **Project settings → Service accounts → Generate new private key:** tải file JSON. Đây là khóa bí mật, chỉ dán vào Vercel, không gửi qua chat và không đưa lên GitHub.

Gói Firebase miễn phí (Spark) là đủ. Ảnh lưu ngay trong Firestore. Muốn dùng Cloud Storage thì cần gói Blaze và đặt thêm `FIREBASE_STORAGE_BUCKET`.

## 2. Vercel

Import repo rồi thêm các biến sau vào **Environment Variables**:

| Biến | Giá trị |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | `apiKey` |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `projectId` |
| `FIREBASE_SERVICE_ACCOUNT` | Toàn bộ nội dung file JSON. Thêm riêng một dòng, đừng dán chung khối. |
| `ADMIN_EMAILS` | Email MC, cách nhau bằng dấu phẩy |
| `EVENT_ID` | Mã lượt chơi, ví dụ `noel-2026`. Diễn tập trên bản thật thì dùng mã khác. |
| `CRON_SECRET` | Tùy chọn. Chuỗi ngẫu nhiên dài, để Vercel tự xóa dữ liệu quá hạn mỗi ngày. |

Deploy xong, chép tên miền production rồi vào **Firebase → Authentication → Settings → Authorized domains → Add domain**.

Đổi biến môi trường xong phải **Redeploy** mới có hiệu lực.

## 3. Thử trước khi mời mọi người

- Đăng nhập `/admin` bằng email MC.
- Đăng nhập trang chủ bằng một tài khoản công ty khác trong danh sách.
- Thử một Gmail cá nhân: phải bị từ chối.

## Lỗi thường gặp

| Thông báo | Cách xử lý |
|---|---|
| “Địa chỉ web này chưa được phép đăng nhập” | Chưa thêm tên miền vào Authorized domains. |
| “Ứng dụng cần được cấu hình” | Trang liệt kê đúng biến còn thiếu. Thêm rồi Redeploy. |
| “Ứng dụng chưa được cấu hình xong” | `FIREBASE_SERVICE_ACCOUNT` bị cắt mất dòng. Dán lại toàn bộ file JSON. |
| “Chưa kết nối được” kéo dài | Thường là chưa tạo Firestore. Xem mục Logs trên Vercel để biết chắc. |
| Google báo `disallowed_useragent` | Đang mở trong Zalo hoặc Facebook. Mở bằng Chrome hoặc Safari. |
| Không tạo được khóa service account | Tổ chức Google Cloud đang chặn tạo khóa. Nhờ quản trị viên gỡ chính sách `iam.disableServiceAccountKeyCreation` cho project này. |

## Xóa dữ liệu cá nhân

Bấm **Kết thúc sự kiện** là hẹn xóa sau 7 ngày. Có `CRON_SECRET` thì Vercel Cron tự xóa. Không có thì chạy tay:

```
npm run purge -- --event noel-2026
npm run purge -- --event noel-2026 --confirm noel-2026
```

Lệnh đầu chỉ xem trước. Tài khoản đăng nhập trong Firebase Auth được giữ lại, thêm `--delete-auth-users` nếu project không phục vụ app nào khác.
