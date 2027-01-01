# Lingua Talk V2.3.1

## Luyện đọc
Mở **Luyện phát âm** trong danh mục. Nhập câu tiếng Anh bằng chữ, tối đa 240 ký tự và 40 từ. Nghe mẫu hoặc nghe chậm, nhấn **Thu âm**, đọc câu rồi **Dừng thu**. Mic tự dừng sau 19,5 giây. Nhấn **Chấm phát âm** khi sẵn sàng. Có thể đóng bảng để hủy chấm.

Với tin nhắn thoại English, chọn **Chấm phát âm**. Kiểm tra câu dự định nói và nhấn **Xác nhận và chấm**. Bản thu gốc và transcript trong chat được giữ nguyên. Nếu đang nói, kết thúc lượt trước. Sau khi rảnh tay tạm dừng, tự nhấn Tiếp tục khi muốn nói chuyện lại.

Điểm AI chỉ để tham khảo. Chọn một từ để nghe đoạn tương ứng, xem chuỗi âm vị dự kiến và chuỗi máy nhận ra, nghe mẫu hoặc thu lại từ đó. Thời gian cắt đoạn là ước lượng. Khác biệt giọng vùng miền có thể hợp lệ. Từ màu vàng là gợi ý của engine. Từ khác chưa được xác nhận là đúng. Luyện riêng một từ bằng tai, dùng cả câu khi muốn chấm.

Nhấn **Luyện lại** và giữ nguyên câu mẫu để so sánh tối đa năm lần trong phiên. Bản thu riêng của Lab được giải phóng khi thay bản thu hoặc đóng bảng. Không có đồng bộ hay lưu điểm lâu dài. Nếu báo thiếu dữ liệu, kiểm tra tiếng nền, khoảng cách mic, ngôn ngữ và nội dung câu.

## Đọc kết quả V2.3.1

- Xanh báo nội dung đã khớp sau đối chiếu. Màu này không xác nhận mọi âm đúng. Vàng gợi ý từ nên nghe lại, kể cả khi điểm câu cao. Đỏ báo nhiều bằng chứng cho thấy lệch nội dung. Xám khi thiếu bằng chứng. Một từ chỉ hỗ trợ nghe, đối chiếu và xem âm vị nếu có.
- Khi chấm câu mới, Lab gửi phần tiếng nói đến Whisper ở 127.0.0.1:8001 mà không gợi ý câu mẫu. Với tin nhắn thoại, Lab ưu tiên bản chép gốc dù đã sửa ô nhập. Transcript có thể sai. Hãy nghe lại bản thu. Không đổi lịch sử chat.
- Nhập được số nguyên thông thường. Hãy viết giờ, ngày, số thập phân, tên viết tắt và cách đọc số đặc biệt bằng chữ. Giới hạn áp dụng cả sau khi chuyển số thành chữ.
- Nếu mic lỗi khi luyện lại, nút chấm bị khóa. Chọn **Dùng lại bản thu trước** nếu muốn khôi phục. Khi thu mới thành công bản riêng cũ được giải phóng.
- Xem thời lượng, khoảng lặng ước lượng, căn chỉnh và nguồn đối chiếu trong Cài đặt → Hiện thông số thực tế. Dữ liệu này chỉ nằm trong RAM. Xem [kết quả thực nghiệm](docs/benchmark-v231.md).

## Thư viện giọng đọc
Vào **Cài đặt → Thư viện giọng đọc**. Chọn một trong bốn câu, lọc accent hoặc giới tính, nhấn Nghe thử, Dừng, Chọn hoặc ☆. Yêu thích chỉ lưu ID hợp lệ trong trình duyệt. Giọng English đã chọn được giữ khi còn khả dụng. Mặc định là Bella. Deutsch vẫn dùng Browser Voice.

## Cài đặt local trên Windows
1. Dùng Node 22+, Git, Python 3.11 và thiết lập cơ bản trong README. Chạy `npm run pronunciation:setup` một lần từ gốc repo khi muốn thử Fast. Dành vài GB trống cho PyTorch CPU, dependency và checkpoint. Kiểm tra license trước khi dùng ngoài thử nghiệm cá nhân.
2. Đặt `PRONUNCIATION_ENABLED=true` trong .env và khởi động gateway bằng `npm run dev`. Nếu gateway đã bật cờ và chỉ thiếu service, chạy `npm run pronunciation:start`. URL mặc định là `http://127.0.0.1:8003`. Không tunnel cổng Python. Cấu hình thay thế venv có sẵn bằng STT_PYTHON và TTS_PYTHON khi cần. TTS đọc model và voice từ .runtime của worktree.
3. Kiểm tra `npm run health`. Mở [localhost](http://localhost:31789) trên máy chủ. Service sẵn sàng có thể báo loaded=false cho tới lần chấm đầu. Không cần Internet để chấm sau setup. Chấm qua ngrok mặc định tắt kể cả khi có URL. Chỉ sau khi xác minh quyền triển khai, đặt PRONUNCIATION_PUBLIC_LICENSE_CONFIRMED=true, PRONUNCIATION_PUBLIC_ORIGIN bằng URL HTTPS chính xác dạng https://ten-mien.ngrok-free.app (không có dấu / cuối) và PRONUNCIATION_PUBLIC_TOKEN bằng chuỗi ngẫu nhiên riêng từ 32 đến 128 ký tự ASCII in được, không khoảng trắng. Chia sẻ mã qua kênh riêng, nhập trong Lab khi cần. Không lưu mã vào Git hoặc URL. Khi thay đổi .env cần khởi động lại gateway.
4. Chạy `npm run pronunciation:benchmark` khi ứng dụng rảnh. Đo với Kokoro, gọi cả STT và chat, giải phóng worker trước và sau khi đo. `npm run ai:release` giải phóng cả worker phát âm, Whisper STT và phiên AI do dự án quản lý. `npm run stop` dừng các tiến trình thuộc project root, kể cả tunnel nếu project quản lý tunnel.
5. Kiểm thử Chrome cần Playwright cài sẵn hoặc đặt PLAYWRIGHT_PATH tới module. Chạy `node --env-file=.env scripts/samples.mjs` để tạo fixture tổng hợp rồi `node --env-file=.env scripts/qa-v23.mjs`. Cấu hình kiểm thử này dùng đủ 28 voice, Chrome headless, mic giả, lượt chat bằng fixture và mô phỏng service offline. Ảnh ở .runtime/v23-shots.

Xem [nghiên cứu và giới hạn](docs/pronunciation-research.md) và [hướng dẫn hội thoại](GUIDE-V2.2.md).
