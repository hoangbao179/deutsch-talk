# AI Language Lab

Ứng dụng luyện hội thoại Anh – Đức theo lượt trên PC. Giao diện tiếng Việt dùng HTML/CSS/JS thuần. Node.js 22+ phục vụ giao diện, kiểm tra Basic Auth và gọi hai dịch vụ loopback. Faster Whisper chạy CPU int8. Ollama mặc định dùng Qwen3 4B. Trình duyệt phát câu trả lời bằng SpeechSynthesis. Không cần npm install hay cơ sở dữ liệu.

## Chạy trên Windows (PowerShell)

Cài Node.js 22+, Python 3.11 x64 và Ollama. Mở terminal tại thư mục dự án. Kiểm tra model đã có trước khi tải. Các bước tải model cần mạng và có thể dùng nhiều dung lượng.

```powershell
node -v
ollama list
Invoke-RestMethod http://127.0.0.1:11434/api/tags
```

Nếu không kết nối được, mở Ollama hoặc chạy `ollama serve` trong terminal riêng. Chỉ chạy `ollama pull qwen3:4b` khi muốn tải model còn thiếu. Để đổi model, đặt `OLLAMA_MODEL` trong .env theo tên từ `ollama list`, chọn model hỗ trợ JSON schema và khởi động lại Node.

### Terminal 1 · Whisper

```powershell
if (!(Test-Path .venv)) { py -3.11 -m venv .venv }
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:WHISPER_MODEL = "small"
.\.venv\Scripts\python.exe stt.py
```

Lần chạy đầu, Faster Whisper tự tải model nếu chưa có trong cache. Có thể chọn `base` đa ngôn ngữ để giảm tài nguyên. Tránh bản đuôi .en vì cần nhận diện cả tiếng Đức. Chờ dòng Whisper ready. Đặt biến môi trường Python trong terminal này vì stt.py không đọc .env.

### Terminal 2 · Web

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Đặt DEMO_PASSWORD riêng, ngẫu nhiên, ít nhất 12 ký tự ASCII, không bắt đầu bằng change-this. Giữ kín .env. Chọn PORT còn trống (mặc định 3000). Biến môi trường đã đặt trong PowerShell có ưu tiên cao hơn .env.

```powershell
npm.cmd run check
npm.cmd test
npm.cmd start
```

Mở địa chỉ do terminal in ra, mặc định http://localhost:3000, đăng nhập bằng tài khoản `demo` và mật khẩu đã đặt. Dùng Ctrl+C để dừng từng dịch vụ. Giữ các cổng trên máy cá nhân.

## Luyện nói

Chọn Deutsch hoặc English, A1 đến B2 và tình huống. Trên màn hình nhỏ, nhấn biểu tượng cài đặt ở góc phải. Chế độ giáo viên để bạn đặt câu hỏi và AI đóng vai học sinh. Đổi một trong ba lựa chọn hoặc nhấn Hội thoại mới sẽ dừng đọc, xóa tin nhắn và câu nháp. Khi đang thu hoặc chờ xử lý, hãy kết thúc lượt trước khi đổi.

Nhấn mic để nói, nhấn lần nữa để dừng. Mỗi lượt tối đa 25 giây. Sửa transcript rồi nhấn Enter hoặc nút gửi. Shift+Enter xuống dòng. Có thể bật tự gửi. Nhập trực tiếp nếu chưa chạy Whisper. Mở nhận xét dưới câu của bạn để xem giải thích. AI có thể hiểu sai, sửa sai hoặc lệch vai. Transcript không đủ để đánh giá phát âm.

Chọn giọng và tốc độ 0.5–1.5×. Trình duyệt chỉ lưu ngôn ngữ, trình độ, giọng và tốc độ vào localStorage. Audio và nội dung trò chuyện không được lưu vào đó. Giọng có nhãn local được ưu tiên. Giọng khác có thể gửi văn bản tới dịch vụ của hệ điều hành hoặc trình duyệt. Chọn giọng local nếu cần giữ văn bản trên PC.

## Chẩn đoán

- **Mic** · Dùng Chrome/Edge trên localhost, cho phép microphone trong Windows và quyền trang web. Vào Microphone → Tìm thiết bị để chọn đúng đầu vào. Dùng tai nghe nếu mic thu tiếng loa.
- **Whisper** · Chạy `Test-NetConnection 127.0.0.1 -Port 8001` để kiểm tra cổng, sau đó thử ghi một câu ngắn để kiểm tra nhận diện. Kiểm tra ngôn ngữ, terminal Python và model nếu transcript trống.
- **Ollama và GPU** · Kiểm tra API tags như trên. Trong khi gửi câu, chạy `ollama ps` và xem cột PROCESSOR. Với NVIDIA, chạy `nvidia-smi` để kiểm tra driver và VRAM. Whisper vẫn chạy CPU. Nếu gặp 503, kiểm tra dịch vụ tương ứng và tên model. Với 429, đợi lượt hiện tại hoặc cửa sổ giới hạn kết thúc.
- **Giọng đọc** · Cài giọng de-DE, en-US hoặc en-GB trong Windows, mở lại trình duyệt. Danh sách, tốc độ thực và khả năng tự phát tùy thiết bị. Nhấn Nghe lại nếu tự phát bị chặn. Thiếu giọng vẫn dùng được văn bản.
- **Developer Metrics** · STT và LLM là thời gian Node xử lý từng yêu cầu. Token/s tính từ eval_count và eval_duration của Ollama. Tổng đo từ lệnh dừng ghi đến sự kiện onstart của lần tự đọc, bao gồm thời gian sửa câu. Đây là tín hiệu trình duyệt, không đo âm thanh vật lý. Dấu — nghĩa là chưa có dữ liệu.

## API và giới hạn

Cả hai POST cần Basic Auth và X-Demo-Request bằng 1. /api/chat nhận JSON gồm text, level, history (các cặp user/ai), language (de mặc định hoặc en) và scenario (free mặc định, introduction, daily, restaurant, shopping, travel, interview, teacher). /api/transcribe nhận audio thô và header X-Language, mặc định de. Ngôn ngữ ngoài danh sách trả 400.

Cấu hình chung nằm ở public/config.js, prompt và lịch sử ở prompt.js. Giữ tối đa 6 cặp gần nhất, giới hạn thêm theo ký tự để dành chỗ cho prompt. Số token thực phụ thuộc văn bản. Ollama dùng context 2048 và tối đa 256 token đầu ra. Một tác vụ AI tại một thời điểm, 30 yêu cầu/phút toàn ứng dụng, timeout upstream 60 giây, audio tối đa 3 MiB và 30 giây sau giải mã. Chỉ dùng cho thử nghiệm cá nhân.

## Kiểm thử trên PC

Chạy thêm `python -m py_compile stt.py` và `python test/stt_test.py`. Test tự động dùng dịch vụ giả lập.

- [ ] Thử tiếng Anh và Đức ở A1/B2 với câu đúng, câu sai và câu hỏi trực tiếp.
- [ ] Thử cả tám vai, đổi tình huống khi đang đọc và kiểm tra lịch sử đã xóa.
- [ ] Kiểm tra mic thật, từ chối quyền, sửa transcript, tự gửi, nhấn gửi liên tiếp.
- [ ] Thử nghe lại, dừng, đổi giọng và tốc độ, tải lại trang để kiểm tra tùy chọn.
- [ ] Tắt từng dịch vụ, kiểm tra thông báo lỗi và gửi lại sau khi khởi động.
- [ ] So sánh Developer Metrics với ollama ps khi model nguội và sau vài lượt.
