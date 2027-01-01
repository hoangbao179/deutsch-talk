# Luyện nói với Lingua Talk V2.2.6

## Tin nhắn thoại và nghe đối chiếu

- Nhấn nút tròn để phát hoặc tạm dừng. Chạm, kéo hoặc dùng phím mũi tên trên thanh sóng để tua. Trình duyệt giải mã bản thu một lần, giữ 84 giá trị đỉnh trong RAM. Nếu không giải mã được sóng, thanh tua thông thường vẫn hoạt động với định dạng trình duyệt phát được.
- Mở **Nghe đối chiếu** dưới câu của bạn. **Giọng của tôi** phát bản gốc, **Giọng AI** đọc văn bản trong ô. Nút **Nghe đối chiếu** trong bảng phát bản gốc, đợi phát xong, nghỉ 0,5 giây rồi đọc mẫu. Có thể dừng bất cứ lúc nào. Đây là công cụ tự nghe, không chấm điểm.
- **Sửa** chỉ thay đổi câu đọc mẫu. **Câu gốc** khôi phục lời của tin nhắn. **Câu đã sửa ngữ pháp** xuất hiện nếu AI có gợi ý khác. Tối đa 1.000 ký tự, mỗi phần TTS tối đa 600 ký tự. Chọn 0,75× / 0,85× / 1,0× / 1,15× độc lập với hội thoại. Bản thu luôn phát ở tốc độ gốc.
- Tiếng Anh dùng giọng Kokoro đã chọn hoặc giọng trình duyệt. Tiếng Đức dùng giọng trình duyệt. Mỗi tin giữ ngôn ngữ khi gửi. Chỉ khi bạn yêu cầu nghe mẫu, Kokoro mới tạo audio mẫu. Cache LRU tối đa 24 MiB trong tab theo engine, ngôn ngữ, câu, giọng và tốc độ. Xóa hội thoại để xóa cache.
- Khi đang chờ nói ở chế độ rảnh tay, nghe lại sẽ tạm dừng mic. Nhấn **Tiếp tục** khi muốn luyện tiếp. Hoàn tất ghi âm trước khi nghe đối chiếu.
- Menu **⋯** có các thao tác phù hợp từng lượt. Nhấn Escape để đóng. Với bản nháp chưa nhận diện, **Gửi** chạy Whisper trước khi hỏi AI. Dưới câu AI, **Đọc chậm** chỉ thay đổi tốc độ cho lần phát đó.

## Bắt đầu

1. Chọn tiếng Đức hoặc tiếng Anh. Nếu chưa rõ trình độ, chọn tự động. Bạn cũng có thể chọn khoảng hai bậc liền nhau hoặc đặt một bậc cố định trong phần nâng cao.
2. Cho phép dùng mic khi sẵn sàng. Chọn thiết bị, nói thử 5 giây và nghe lại. Bản thử ở trong tab và không gửi cho Whisper. Nếu chưa tiện nói, bỏ qua để nhập chữ.
3. Chọn tình huống. Nghe câu mở đầu rồi nhấn mic. Nói tiếp khi thanh chờ đang chạy để giữ lượt. Nhấn **Gửi** để kết thúc ngay, **Thu lại** để nói lại từ đầu hoặc **Hủy** để bỏ lượt.

## Giữ nhịp trò chuyện

- Trong Cài đặt, chọn chờ 1,5 / 2,5 (mặc định) / 4 / 5 giây hoặc Thủ công. Khi nâng cấp từ V2.2.3 hoặc V2.2.4, ứng dụng giữ nguyên tên mức đã chọn. Chọn Chậm hoặc Kiên nhẫn nếu cần nghỉ lâu hơn giữa câu. Nhấn **Gửi** để kết thúc ngay. Khi không tải được bộ phát hiện giọng, hãy dùng nút dừng thủ công.
- Một thanh hiển thị thời lượng thu tối đa 30, 60 hoặc 120 giây. Thanh thứ hai chỉ xuất hiện lúc chờ nói tiếp. Nếu chưa chọn độ nhạy, ứng dụng dùng **Tự động**. Cứ nói ngay khi mic mở, không cần giữ im lặng hay chỉnh mic trước. Ứng dụng tự theo dõi tiếng nền giữa các câu. Các mức đã lưu **Cao**, **Cân bằng** hoặc **Chống ồn** được giữ nguyên. Bạn có thể chọn **Tự động** trong Cài đặt nếu muốn. Chống ồn có thể bỏ sót giọng nhỏ. Độ nhạy độc lập với thời gian chờ.

  | Độ nhạy | WebRTC mode | Bắt đầu | Xác nhận im lặng | Nói tiếp |
  |---|---|---|---|---|
  | Tự động | 1 và 3 | 240 ms | 160 ms | 240 ms |
  | Cao | 2 | 220 ms | 180 ms | 200 ms |
  | Cân bằng | 2 | 240 ms | 160 ms | 240 ms |
  | Chống ồn | 3 | 280 ms | 160 ms | 300 ms |

  Mỗi khung dài 20 ms. Cửa sổ xác nhận giọng cho phép tối đa hai khung hụt và kết thúc bằng khung có giọng. Khoảng chờ tính từ khung im lặng đầu tiên, cho phép một khung nhiễu trong lúc xác nhận im lặng. Nếu lời nói mới bắt đầu trước hạn, thanh giữ ở 0 khi cần thêm thời gian kiểm tra, tối đa bằng thời gian xác nhận nói tiếp. Chỉ giọng đã xác nhận mới xóa mốc gửi. Sau 15 giây chưa phát hiện giọng, ứng dụng bỏ lượt tự động.
- Bật duyệt transcript nếu muốn nghe lại, sửa chữ, xóa hoặc thu lại trước khi gửi AI. Whisper đã nhận bản ghi ở bước này. Văn bản dài hơn 1.000 ký tự cần rút gọn trước khi gửi. Menu lượt cho phép thử lại với cấu hình ban đầu. Hoàn tác lượt cuối để quay lại ngữ cảnh và độ khó trước đó.
- Bắt đầu chế độ rảnh tay để mic tự mở khi AI đọc xong. Khi duyệt transcript, nhấn gửi để tiếp tục. Dùng tạm dừng khi cần nghỉ và kết thúc khi xong. Nếu chuyển tab, kiểm tra trạng thái trước khi tiếp tục. Nên đeo tai nghe để giảm tiếng vọng.

## Khoảng lặng cuối bản thu

Với Smart Voice và rảnh tay, khi hết thanh chờ, ứng dụng giữ từ đầu bản ghi đến 400 ms sau khung giọng nói cuối được xác nhận. Mọi khoảng nghỉ giữa câu vẫn còn. Nhấn **Gửi**, dùng Thủ công hoặc dừng do hết thời lượng sẽ giữ nguyên bản thu.

Trình phát, sóng âm và Whisper dùng chung bản ghi. Smart Voice có thể chuyển bản nén sang WAV mono 16 kHz, nên tệp có thể lớn hơn dù thời gian phát ngắn hơn. Nếu không xác định được điểm cắt đáng tin cậy hoặc không giải mã được, ứng dụng dùng bản gốc. Trong Developer Settings, trường `latestRecording.trim` cho biết thời lượng trước và sau khi cắt.

## Rảnh tay V2.2.2

Trong Cài đặt, chọn **Thời gian chờ bạn bắt đầu nói** 30, 60 hoặc 120 giây. Mặc định là 60 giây. Hết thời gian này, mic tắt và bạn có thể nhấn **Tiếp tục**. Giới hạn thời lượng nói chỉ bắt đầu khi đã xác nhận giọng. Khoảng chờ nói tiếp vẫn được đặt riêng.

Sau khi giọng AI phát xong, mic bắt đầu nghe và giữ đoạn đầu trong bộ đệm. Trong 360 ms đầu, ứng dụng chờ xác nhận giọng còn tiếp tục để hạn chế tiếng vọng. Giữ bật lọc tiếng vọng nếu dùng loa ngoài. Khi đã nhận giọng, ứng dụng dùng PCM mono 16 kHz để tạo WAV, giữ khoảng 400 ms trước lúc bắt đầu nói cùng cửa sổ xác nhận. Thời gian dài trước đó không gửi lên Whisper.

Nếu không nhận diện được, hãy nói lại sau thông báo nhẹ. Mỗi lần thử dùng một bản thu mới và dùng chung hạn chờ ban đầu. Sau ba lần liên tiếp, ứng dụng tạm dừng để bạn kiểm tra mic. Nếu bản thu có thể chứa lời nói, hãy tạm dừng rồi mở Cài đặt để nghe lại bản chưa nhận diện gần nhất. Bản này được thay khi có bản mới cần giữ, hoặc xóa khi xóa hội thoại hay rời trang.

## AI nhớ được bao nhiêu lượt?

Với BALANCED, mỗi câu mới có thể dùng 30 cặp hỏi đáp gần nhất trong cửa sổ 8.192 token. Xem số cặp thực sự đã gửi trong Developer Settings. Câu quá dài có thể khiến các cặp cũ nhất bị loại sớm. Tạm dừng rảnh tay vẫn giữ lịch sử. Tải lại trang, đổi bài hoặc bắt đầu hội thoại mới sẽ xóa ngữ cảnh đang dùng.

## Độ khó

Tiếng Đức hỗ trợ A1–B2, tiếng Anh A1–C2. Server kiểm tra giới hạn ở mỗi yêu cầu. Trong chế độ tự động hoặc khoảng, AI đề xuất tăng, giảm hoặc giữ trong cùng phản hồi. Ba đánh giá hợp lệ liên tiếp cùng đề xuất tăng hoặc giảm mới làm thay đổi một bậc trong giới hạn. Câu dưới 5 từ và tín hiệu thiếu hoặc sai được bỏ qua. Có thể tự chỉnh độ khó. Đây chỉ là gợi ý luyện tập, không phải kết quả thi CEFR.

## Vận hành và số đo

[libfvad-wasm](https://github.com/OzymandiasTheGreat/libfvad-wasm) đóng gói WebRTC VAD gọn nhẹ, xử lý PCM ngay trên máy. File dist/libfvad.wasm của @ozymandiasthegreat/vad 2.0.7 được lưu thành public/libfvad-2.0.7.wasm (15.331 byte), cache immutable một năm. Khi nâng cấp cần đổi tên theo phiên bản. Xem [BSD 3-Clause](third-party/libfvad/LICENSE), PATENTS và AUTHORS cùng thư mục. Không truyền âm thanh liên tục lên server. Giới hạn 6 MiB đủ cho khoảng 1,92 MB ở 128 kbps hoặc 3,84 MB PCM mono 16 kHz 16 bit trong 120 giây.

Chrome headless trên máy phát triển, hai mẫu khoảng 3,9 giây mỗi chế độ với mic mô phỏng. Tỷ lệ thời gian luồng chính bận trung bình là 10,14% khi thu thủ công và 10,50% khi bật Smart Voice, chênh 0,36 điểm phần trăm. Riêng bộ phát hiện mất khoảng 270 ms cho 45.590 khung. Mẫu ngắn, không đại diện CPU toàn máy. Máy bận có thể làm chậm xử lý khung và đếm ngược.

## Kiểm tra với mic thật

- Thử từ chối rồi cấp quyền, đổi thiết bị, nghe lại 5 giây.
- Nói nhỏ, nói ngay khi mở mic, ngừng giữa câu rồi nói tiếp trước và sau mốc chờ. Thử phòng yên và khi có quạt.
- So sánh loa ngoài và tai nghe qua 5 lượt rảnh tay, kiểm tra AI có tự nghe mình không.
- Thử tạm dừng lúc AI đọc, chuyển tab, khóa màn hình và kết thúc. Kiểm tra biểu tượng mic tắt.
- Mở bàn phím điện thoại để sửa lời nhận diện, kiểm tra nút gửi và thử bản thu dài 120 giây.

## V2.3 · Hội thoại tự nhiên

Ngay dưới bản ghi vừa được trả lời, chọn **Sửa câu** để sửa chữ và gửi lại, hoặc **Hủy** để giữ nguyên. Bản thu gốc vẫn phát được sau khi sửa. **Nói lại** bỏ lượt vừa rồi và mở mic để thu lại. **Nghe mẫu** mở phần đối chiếu để nghe chậm hoặc thay đổi nội dung đọc. Nếu đang thu âm rảnh tay, hãy tạm dừng trước khi sửa.

Trong Cài đặt → Cài đặt nâng cao, bật **Xem lại trước khi gửi** nếu muốn kiểm tra mọi bản ghi. Độ nhạy Tự động dùng mức giọng vừa nhận trên cùng mic trong 90 giây để giảm kích hoạt bởi tiếng nói nhỏ ở xa. Lượt đầu chưa có mức tham chiếu. Nếu có nhiều người nói gần nhau, thử Chống ồn. Nếu đổi người nói và giọng mới nhỏ hơn nhiều, thử Cao hoặc mở hội thoại mới.

## V2.4 · Hỗ trợ hội thoại, phiếu ôn tập và tối ưu chạy nền

Trong cả **Trò chuyện tự do** lẫn **các tình huống nhập vai** (Nhà hàng, Mua sắm, Du lịch, Phỏng vấn xin việc, Phỏng vấn Ausbildung...), chọn **Gợi ý trả lời** để xem ba cách phản hồi theo đúng vai của bạn hoặc **Từ vựng** để xem cụm từ kèm nghĩa tiếng Việt. Mỗi lần nhấn dùng một yêu cầu AI cục bộ. Chỉ câu bạn thực sự gửi mới được tính vào lịch sử và trình độ. Riêng **Đổi chủ đề** chỉ xuất hiện trong Trò chuyện tự do, luân phiên qua tám chủ đề tiếng Anh hoặc Đức trên máy. Tạm dừng chế độ rảnh tay để mở các công cụ này.

Ở trình độ **B2–C2**, khi câu của bạn đã đúng ngữ pháp nhưng diễn đạt còn đơn giản, dưới phản hồi của AI có thể xuất hiện mục thu gọn **Gợi ý diễn đạt** với gợi ý từ vựng hoặc collocation tự nhiên hơn.

Nhấn **Phiếu ôn tập phiên** ở thanh bên để xem tóm tắt toàn bộ lỗi ngữ pháp đã sửa, gợi ý diễn đạt B2–C2, từ vựng/mẫu câu đã tra và các từ phát âm cần nghe lại trong phiên hiện tại. Bạn có thể **Sao chép Markdown** hoặc **Tải phiếu (.md)** về máy. Toàn bộ dữ liệu này chỉ đọc tạm thời từ RAM và tự xóa khi hoàn tác, đổi tình huống, tạo hội thoại mới hoặc đóng trang.

Luồng thu Smart Voice và rảnh tay ưu tiên lấy mẫu PCM trên audio thread riêng qua `AudioWorklet` (`pcm-worklet.js`, tự lùi về `AnalyserNode` khi trình duyệt không hỗ trợ) và giới hạn vẽ sóng âm `<canvas>` ở khoảng 24 FPS để giảm tải CPU/GPU khi mở mic. Dịch vụ Whisper tự giải phóng model khỏi bộ nhớ sau khoảng thời gian rảnh (`STT_IDLE_TTL_SECONDS`, mặc định 180 giây hoặc theo `AI_IDLE_TTL_SECONDS`) và tự nạp lại ở lượt nói kế tiếp.

Với bản chạy từ nhánh này, đặt `WHISPER_MODEL=turbo` trong .env và khởi động lại STT để dùng CUDA INT8/FP16. Cần có thư viện CUDA tương thích. Nếu khởi tạo GPU báo lỗi, dịch vụ thử Small CPU. Xem model và thiết bị thực tế trong Developer Settings. Dùng `WHISPER_MODEL=small` để quay lại CPU.

Chạy `python scripts/compare_stt.py small cpu`, `python scripts/compare_stt.py medium cpu` và `python scripts/compare_stt.py turbo cuda` trong môi trường faster-whisper với các model đã lưu, CUDA trên PATH và hai mẫu trong scripts/FIXTURE.md. Báo cáo trung vị ba lần sau một lần làm nóng, tổng VRAM máy và khoảng cách chỉnh sửa theo từ. Hai mẫu ngắn không đo được độ chính xác với giọng từng học viên.
