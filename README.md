# Deutsch Talk

Prototype luyện hội thoại tiếng Đức hoặc tiếng Anh theo lượt: microphone → faster-whisper Small CPU INT8 → Qwen3 4B qua Ollama/GPU → SpeechSynthesis theo ngôn ngữ đã chọn. Frontend HTML/CSS/JavaScript, backend Node.js, không database và không cần npm install.

## Chạy trên Windows

Cần Node.js 22+, Git và PowerShell. `setup.ps1` có thể cài Python 3.11/Ollama bằng WinGet nếu thiếu; không thay đổi driver, firewall hay BIOS. Nguồn chính thức: [Python](https://www.python.org/downloads/release/python-3119/), [Ollama](https://ollama.com/download/windows), [ngrok](https://ngrok.com/download/windows).

```powershell
git clone -b dev https://github.com/hoangbao179/deutsch-talk.git
cd deutsch-talk
.\scripts\setup.ps1
.\scripts\start.ps1
```

Lần đầu tải Qwen3 4B (~2,5 GB) và faster-whisper Small. Cần ít nhất 8 GB ổ trống, Internet cho cài đặt/tải model. Setup có thể chạy lại; model và venv đã có được tái sử dụng. Nếu Windows chặn script, chạy bằng PowerShell với `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1` (chỉ áp dụng cho process đó), tương tự với start.

Mở [http://localhost:31789](http://localhost:31789). Username `demo`; mật khẩu local mặc định được setup tạo từ cấu hình thử nghiệm đã yêu cầu, xem trong `.env`. Giữ `.env` ở local, không đưa lên Git. Cấu hình có sẵn được giữ nguyên. Start nạp model/warm-up trước khi báo sẵn sàng; không mở ngrok.

```powershell
.\scripts\health.ps1
.\scripts\stop.ps1
.\scripts\start.ps1 -OpenBrowser
```

Log và PID nằm trong `.runtime/` (Git ignore). Stop chỉ dừng PID do script tạo, kiểm tra đường dẫn executable và thời điểm tạo; Ollama đã chạy từ trước vẫn tiếp tục chạy. Khi startup lỗi, đọc `.runtime/*.err.log`, chạy stop rồi start lại. Mặc định các port 31789/8001/11434 chỉ bind loopback; script không chiếm port đã thuộc service khác.

## Sử dụng

1. Chọn **Tiếng Đức · Deutsch** hoặc **Tiếng Anh · English**, rồi A1/A2/B1. Đổi ngôn ngữ bắt đầu hội thoại mới, xóa lịch sử cũ và chỉ liệt kê voice đúng ngôn ngữ. Chế độ Anh giúp kiểm thử dễ hơn; lời nhận xét vẫn bằng tiếng Việt. Nhấn cấp quyền microphone rồi chọn thiết bị thu âm.
2. Nhấn Nghe lại AI để nghe câu mở đầu. Tự động phát hoạt động sau thao tác hội thoại mới/đổi trình độ và sau câu trả lời; trình duyệt có thể yêu cầu tương tác trước khi phát.
3. Nhấn Bắt đầu nói, rồi Kết thúc lượt nói (tự dừng sau 25 giây). AI đang nói sẽ được dừng trước khi mở mic.
4. Whisper hiển thị nguyên văn trong hội thoại. Tắt Tự gửi để sửa nội dung trong ô nhập; transcript gốc được giữ riêng với nội dung thực tế gửi AI.
5. Xem câu sửa, nhận xét tiếng Việt và câu trả lời/câu hỏi tiếp theo bằng ngôn ngữ đã chọn. Chỉ phần trả lời đó được đọc, không đọc nhận xét tiếng Việt.
6. Có thể nhập text thay microphone, nghe lại/dừng giọng và bắt đầu hội thoại mới.

UI chỉ dùng voice đúng ngôn ngữ hội thoại đang chọn. Nếu thiếu voice, UI thông báo thay vì đọc bằng ngôn ngữ khác. Giọng có nhãn local/online theo trình duyệt. Giọng online của OS/trình duyệt có thể gửi văn bản ra ngoài; chọn giọng local để tránh điều này. STT và LLM không gửi nội dung sang API AI bên ngoài. Không chấm phát âm từ transcript.

## Cấu hình

`.env.example` liệt kê toàn bộ biến được hỗ trợ. `.env` không bị ghi đè khi chạy lại setup.

| Biến | Mặc định / ý nghĩa |
| --- | --- |
| PORT | 31789, web bind 127.0.0.1 |
| DEMO_PASSWORD | Setup tạo mật khẩu demo local; tối thiểu 12 ký tự |
| OLLAMA_MODEL | qwen3:4b |
| OLLAMA_URL | http://127.0.0.1:11434, bắt buộc loopback HTTP |
| STT_URL | http://127.0.0.1:8001, bắt buộc loopback HTTP |
| WHISPER_MODEL | small hoặc base; CPU/int8, 4 thread, beam 1, VAD, language de/en theo lựa chọn hội thoại |
| AI_TIMEOUT_MS | 60000, gồm thời gian chờ queue + nhận body + upstream |
| AI_MAX_CONTEXT | 2048, cấu hình Ollama num_ctx, lịch sử tối đa 6 lượt và giới hạn ký tự |
| AI_MAX_OUTPUT_TOKENS | 256 |
| AI_QUEUE_MAX | 10 request chờ, một tác vụ AI đang chạy |
| AI_RATE_LIMIT | 30 POST/phút trên toàn ứng dụng, gồm cả STT và chat |

Không thêm AI_PARALLEL hoặc WHISPER_DEVICE/COMPUTE_TYPE vì prototype cố định một tác vụ AI và Whisper CPU INT8. URL upstream có thể đổi trong Node; script Windows khởi động Whisper/Ollama ở port mặc định 8001/11434. Đổi endpoint trong cấu hình nghĩa là phải tự vận hành service loopback tương ứng. Health xác nhận kết nối và model hiện diện; không chứng nhận chất lượng câu trả lời hoặc microphone.

## Kiểm thử

```powershell
npm run check
npm test
.\.venv\Scripts\python.exe -m py_compile stt.py
.\.venv\Scripts\python.exe test/stt_test.py
.\scripts\benchmark.ps1
```

- `npm test`: mock backend/Ollama/STT và DOM/MediaRecorder/SpeechSynthesis, kiểm tra validation, timeout, queue, auth, transcript, cleanup; không sử dụng mic thật.
- Python test: decoder audio thật, gồm WAV hợp lệ, audio lỗi và vượt 30 giây; nạp model đã cache.
- Benchmark: API Ollama thật, lần lượt 1/2/5/10 request, lưu `benchmark-results.json` (ignored). p50/p95 dùng nearest rank trên từng batch nhỏ, gồm cả thời gian queue; đây là benchmark ứng dụng với AI chạy tuần tự, chưa đo giới hạn GPU. Rate limit dùng chung; đợi cửa sổ 60 giây nếu vừa gửi nhiều request.
- Integration Đức/Anh: sau khi có hai fixture trong `.runtime/` theo [scripts/FIXTURE.md](scripts/FIXTURE.md), chạy `node --env-file=.env scripts/integration.mjs`. Kiểm tra A1/A2/B1, JSON, một số correction, prompt injection mẫu, audio Đức thật và STT → LLM. Kết quả lưu `integration-results.json` (ignored).

Xem [AUDIT_REPORT.md](AUDIT_REPORT.md) để biết số đo và giới hạn đã kiểm chứng. Mic thật, loa/TTS thực tế, Chrome/Edge/Android/iOS và tunnel cần kiểm thử trên thiết bị; mock không chứng minh tương thích trình duyệt.

## Public bằng ngrok

Chỉ thực hiện khi chủ động muốn public. Đổi mật khẩu demo thành mật khẩu ngẫu nhiên ít nhất 24 ký tự chứa chữ hoa/thường/số, rồi stop/start web. Có thể tạo chuỗi ngẫu nhiên bằng `[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))` trong PowerShell 7; lưu riêng vào `.env`, không commit.

Cài ngrok từ nguồn chính thức nếu thiếu. Lấy token tại [ngrok dashboard](https://dashboard.ngrok.com/get-started/your-authtoken), nhập lệnh `ngrok config add-authtoken <token>` trong terminal riêng. Không gửi token vào chat/log/repository.

```powershell
.\scripts\tunnel.ps1
```

Script kiểm tra health, mật khẩu và ngrok config rồi chỉ tunnel web; nhấn Ctrl+C để đóng. Không tunnel Whisper/Ollama. Chia sẻ URL HTTPS và mật khẩu riêng. Tunnel chưa được mở trong phiên audit.

## Giới hạn

Dành cho demo nhóm nhỏ. Audio upload tối đa 3 MiB, client thu tối đa 25 giây, decoder dừng ở 30 giây. Giới hạn queue/rate dùng chung giữa người thử, không phải quota từng người. Timeout hủy HTTP tới upstream; inference native Whisper đã bắt đầu có thể tiếp tục tới khi hoàn tất. Lịch sử chỉ ở RAM/tab, không có tài khoản cá nhân hay lưu hội thoại.

Prompt và schema giảm lỗi nhưng không bảo đảm AI luôn sửa đúng, không bị prompt injection hay dùng ngữ pháp Đức hoàn hảo. Không dùng như chấm thi tự động. Số đo mẫu ngắn không chứng minh phục vụ 100–200 người. Đánh giá nhận tiếng Đức giọng Việt cần audio thực tế và người đánh giá. Piper local có thể được cân nhắc sau nếu SpeechSynthesis không ổn định.
