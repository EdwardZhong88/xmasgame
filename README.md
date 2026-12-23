# Quà này của ai?

Trò chơi ghép cặp trao quà Giáng Sinh của Mindlab.ai: 18 người, 5 câu hỏi, 9 cặp.

- `/` người chơi, `/admin` trang MC, `/stage` màn hình lớn
- Chỉ email @athena.studio có trong danh sách sự kiện mới đăng nhập được, và chỉ bằng Google

## Triển khai lên Vercel

1. Import repo này vào Vercel, thêm các biến trong `.env.example`.
2. Firebase → Authentication → Settings → Authorized domains: thêm tên miền Vercel.
3. Mở `/admin` bằng email MC, nhập danh sách, gắn ảnh, đánh dấu có mặt, bốc 18 người, mở trả lời.

## Diễn tập trên máy

`npm install` rồi `npm run demo`. Dữ liệu giả, không cần Google.

Danh sách và ảnh thật nằm trong `private/`, đã được loại khỏi Git.
