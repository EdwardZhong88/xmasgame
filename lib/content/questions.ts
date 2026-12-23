import 'server-only'
import type { OptionId, QuestionId } from '../domain/constants.ts'

export interface QuestionOption {
  id: OptionId
  text: string
}

export interface Question {
  id: QuestionId
  prompt: string
  options: readonly [QuestionOption, QuestionOption, QuestionOption, QuestionOption]
}

/** Đổi nội dung câu hỏi thì tăng phiên bản. Mỗi lượt chơi lưu lại đúng bản đã mở. */
export const QUESTION_VERSION = 'noel-2026-v1'

export const QUESTIONS: readonly Question[] = [
  {
    id: 'Q1',
    prompt:
      'Ông già Noel kẹt xe ở vòng xoay Lăng Cha Cả. Bạn được gọi cứu viện. Bạn làm gì?',
    options: [
      { id: 'A', text: 'Đặt xe máy, ghi chú “khách có râu, hơi nhiều hành lý”' },
      { id: 'B', text: 'Mở Google Maps, dẫn cả đoàn tuần lộc luồn hẻm' },
      { id: 'C', text: 'Mua hai ly trà sữa ra đứng chờ cùng ổng' },
      { id: 'D', text: 'Mặc đồ đỏ, nhận luôn ca giao quà tối nay' },
    ],
  },
  {
    id: 'Q2',
    prompt:
      'Bạn vừa mở hộp quà. Bên trong có một nút phép thuật dùng được mỗi ngày. Bấm phát là…',
    options: [
      { id: 'A', text: 'Ngủ thêm 30 phút mà đồng hồ vẫn đứng yên' },
      { id: 'B', text: 'Biết ngay trưa nay ăn gì, cả team còn đồng ý' },
      { id: 'C', text: 'Mọi tin nhắn thoại biến thành đúng một câu' },
      { id: 'D', text: 'Túi quần tự mọc ra một món ăn vặt' },
    ],
  },
  {
    id: 'Q3',
    prompt:
      'Con tuần lộc biết nói ghé tai bạn thì thầm “Tối nay quẩy không?”. Bạn trả lời sao?',
    options: [
      { id: 'A', text: '“Đưa mic đây. Bài đầu để tui!”' },
      { id: 'B', text: '“Giữ bàn đi, tui đi lấy thêm đồ nướng.”' },
      { id: 'C', text: '“Chờ xíu, đứng đây ánh sáng đẹp lắm!”' },
      { id: 'D', text: '“Có góc nào ngồi tám mà vẫn nghe được nhau hông?”' },
    ],
  },
  {
    id: 'Q4',
    prompt: 'Bạn là món quà cuối cùng dưới cây thông. Trên hộp dán nhãn gì?',
    options: [
      { id: 'A', text: '“Dễ vỡ. Vui lòng khen trước khi mở.”' },
      { id: 'B', text: '“Lắc nhẹ sẽ phát ra tiếng cười.”' },
      { id: 'C', text: '“Cần sạc bằng cà phê trước khi sử dụng.”' },
      { id: 'D', text: '“Hình ảnh chỉ mang tính minh họa. Bên ngoài đẹp hơn.”' },
    ],
  },
  {
    id: 'Q5',
    prompt: 'Sau bữa tiệc, bạn được mang về một món từ Bắc Cực. Chọn nhanh!',
    options: [
      { id: 'A', text: 'Chiếc tất tự tìm được chiếc còn lại sau khi giặt' },
      { id: 'B', text: 'Xe tuần lộc có nút “về thẳng giường”' },
      { id: 'C', text: 'Hộp bánh tự đầy lại mỗi khi đóng nắp' },
      { id: 'D', text: 'Quả cầu tuyết phát lại khoảnh khắc hài nhất tối nay' },
    ],
  },
]
