/** Bản thật thiếu cấu hình thì dừng ở đây. Không bao giờ tự lùi về chế độ diễn tập. */
export function NeedsConfig({ missing, problems }: { missing: string[]; problems: string[] }) {
  return (
    <main className="admin admin-gate on-snow">
      <h1>Ứng dụng cần được cấu hình</h1>
      {missing.length > 0 && (
        <>
          <p>Còn thiếu các biến môi trường:</p>
          <ul>
            {missing.map((name) => (
              <li key={name}>
                <code>{name}</code>
              </li>
            ))}
          </ul>
        </>
      )}
      {problems.map((text) => (
        <p key={text}>{text}</p>
      ))}
      <p>Thêm xong thì triển khai lại. Hướng dẫn nằm trong README.</p>
    </main>
  )
}
