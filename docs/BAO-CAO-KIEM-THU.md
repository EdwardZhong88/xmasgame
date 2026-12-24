# Báo cáo kiểm thử

Ngày 23/12/2026, bổ sung 24/12/2026.

**Chưa thử:** đăng nhập bằng tài khoản Google thật trên tên miền triển khai, và một lượt đủ người với Firestore thật. Hai việc này cần tài khoản của ban tổ chức.

## Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run lint`, `npm run typecheck` | Không lỗi |
| `npm test` | 88/88 test đạt |
| `npm run build` | Thành công |
| `node scripts/smoke-demo.mjs` | Trọn một lượt bằng trình duyệt trên bản diễn tập |
| `node scripts/acceptance-demo.mjs` | 20/20 mục đạt trên bản diễn tập |
| `node scripts/check-emulator.mjs` | Trọn một lượt trên bản production với Firebase Emulator |

## Từng mục nghiệm thu

**Test** là test tự động ở tầng API. **Trình duyệt** là Chrome trên bản diễn tập. **Emulator** là bản production nối Firebase Auth và Firestore giả lập.

| ID | Nội dung | Test | Trình duyệt | Emulator |
|---|---|:-:|:-:|:-:|
| A01 | Email ngoài danh sách, sai miền, chưa xác minh bị chặn | Đạt | | Đạt |
| A02 | Người chơi không gọi được API của MC | Đạt | | |
| A03 | CSV có BOM, email trùng, dấu tiếng Việt | Đạt | | Đạt |
| A04 | Bốc người, xem ghi chú bên dưới | Đạt | | Đạt |
| A05 | Mọi người cùng 5 câu, cùng thứ tự | Đạt | Đạt | Đạt |
| A06 | Thoát giữa chừng, quay lại và sửa | Đạt | Đạt | |
| A07 | Bài thiếu, thừa câu, sai ký tự, sai phiên bản | Đạt | | |
| A08 | Chạm hai lần, hai tab, gửi lại | Đạt | Đạt | |
| A09 | Thay người trong lúc người cũ đang nộp | Đạt | | Đạt |
| A10 | Thiếu bài hoặc có bài lạ thì không ghép | Đạt | | |
| A11 | 18 người giống nhau: 45 điểm, 34.459.425 cách | Đạt | | |
| A12 | 17 giống, 1 khác: 40 điểm, có câu dẫn dự phòng | Đạt | | |
| A13 | 9 đôi giống hệt: 45 điểm | Đạt | | |
| A14 | Khớp vét cạn trên 4, 6, 8 người | Đạt | | |
| A15 | Hai MC cùng bấm ghép hoặc mở hộp | Đạt | | Đạt |
| A16 | Không lộ cặp chưa mở, lời dẫn hay email | Đạt | Đạt | Đạt |
| A17 | Tải lại sau hộp 6, phát lại, mở tiếp hộp 7 | Đạt | Đạt | |
| A18 | Tên dài, thiếu ảnh, 360×740, TV 1080p, giảm chuyển động | | Đạt | |
| A19 | Mở đủ 9 cặp, xem lưới, đóng | Đạt | Đạt | |
| A20 | Thiếu cấu hình thì dừng, không có đường dẫn diễn tập | Đạt | Đạt | |

## Khác với PRD, theo yêu cầu của ban tổ chức

- **Người vắng tự động 0 điểm và vẫn giữ suất.** PRD bắt đủ 18 người có mặt mới được bốc. Nay ai vắng nhận bài `00000`. Đáp án 0 không trùng với ai, kể cả với người vắng khác. Tới muộn mà lượt chưa khóa thì vẫn trả lời được.
- **Chơi được với số người bất kỳ từ 4 đến 18.** Lẻ người thì có đúng một nhóm ba trao quà vòng tròn. Thuật toán vẫn tối ưu tổng cả phòng và bốc đều, khớp vét cạn từ 4 đến 9 người. Lượt 17 người đã chạy trọn bằng trình duyệt và trên Firebase Emulator.
- **Nút “Chơi lại từ đầu”.** PRD không cho xóa cả lượt trong lúc chơi. Nay MC xóa được bài nộp và kết quả sau hai lần bấm, danh sách và ảnh giữ nguyên.
- **Danh sách và ảnh nạp sẵn** khi MC mở `/admin` lần đầu với sự kiện còn trống.

## Điều cần biết

- Ảnh gốc chỉ rộng 57–184 px nên lên TV hơi mờ.
- Google chặn đăng nhập trong trình duyệt của Zalo và Facebook. App nhận ra và hướng dẫn mở bằng Chrome hoặc Safari.
- Cần có mạng trong suốt buổi. Mất mạng thì trang giữ nguyên hình và tự nối lại.
