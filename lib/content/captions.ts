import 'server-only'
import type { CaptionCode } from '../domain/captions.ts'

/**
 * Câu MC đọc khi hai người cùng chọn một đáp án. Chỉ ở phía server:
 * trình duyệt không bao giờ nhận câu nào trước khi cặp đó được mở.
 */
export const CAPTIONS: Readonly<Record<CaptionCode, string>> = {
  Q1A: 'Hai điều phối viên vừa tìm được tài xế chịu chở cả Bắc Cực.',
  Q1B: 'Từ nay xe tuần lộc có hai người chỉ đường. Chúc cả đoàn ra được hẻm!',
  Q1C: 'Quà có thể đến trễ, nhưng trân châu phải còn dai.',
  Q1D: 'Một ông Noel kẹt xe, Mindlab.ai có ngay hai ông Noel thay ca!',

  Q2A: 'Báo thức đã xin nghỉ việc sau khi gặp bộ đôi này.',
  Q2B: 'Xin mời hai bạn chủ trì cuộc họp khó nhất ngày mai lúc 11 giờ 30.',
  Q2C: 'Hai bạn vừa nghe hết podcast một tiếng trong ba giây.',
  Q2D: 'Đề nghị hai bạn đứng xa đàn tuần lộc đang đói.',

  Q3A: 'MC ơi, giữ chặt micro. Cả hai đang nhìn lên sân khấu.',
  Q3B: 'Cặp này nhận ra nhau từ tiếng thịt xèo trên bếp.',
  Q3C: 'Một người chụp, một người tạo dáng. Rồi đổi ca thêm 80 tấm.',
  Q3D: 'Hai bạn vừa tìm được chiếc bàn có âm lượng lý tưởng nhất đêm nay.',

  Q4A: 'Mời cả phòng khen hai bạn một câu rồi mình mới trao quà nha!',
  Q4B: 'Hộp quà có âm thanh nổi. Mỗi bên một loa!',
  Q4C: 'Hai bạn dùng chung chuẩn sạc. Một ly đen đá là lên nguồn.',
  Q4D: 'Xin xác nhận hàng thật đẹp hơn ảnh. Cho hai bạn một tràng pháo tay!',

  Q5A: 'Tất đã có đôi, giờ hai bạn cũng có người trao quà.',
  Q5B: 'Hai bạn nhớ đặt đúng địa chỉ trước khi bấm nút nha.',
  Q5C: 'Đề nghị hai bạn biểu diễn đóng mở hộp bánh ngay tại bàn.',
  Q5D: 'Cả phòng cười thật to để hai bạn có đoạn phát lại mang về nào!',
}

/** Dùng cho nhóm ba khi lẻ người, vì các câu kia đều nói về hai bạn. */
export const TRIO_CAPTION =
  'Nhóm ba duy nhất tối nay! Quà đi một vòng, ai cũng tặng một món và nhận một món.'

/** Dùng khi hai người không trùng câu nào. */
export const FALLBACK_CAPTION =
  'Một người mang bất ngờ, người kia cũng vậy. Mở quà xem hai bạn có trùng gu lần đầu không nhé!'
