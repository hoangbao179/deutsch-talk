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

## Sử dụng và kiểm tra microphone

1. Chọn **Tiếng Đức · Deutsch** hoặc **Tiếng Anh · English**, rồi A1/A2/B1. Đổi ngôn ngữ reset lịch sử, câu chào, bản thu và voice; nhận xét ngữ pháp vẫn bằng tiếng Việt.
2. Nhấn **Cấp quyền / làm mới mic**, chọn đúng microphone. Quyền được cấp không bảo đảm microphone đang có tín hiệu. Tên mic thực dùng, trạng thái track và dBFS sẽ hiện khi thu.
3. **Manual**: nhấn Bắt đầu nói, nói ở mức bình thường và nhìn waveform / meter thật, rồi Kết thúc lượt nói. Mặc định bản thu được giữ trong RAM; nhấn **Nghe lại bản thu** trước, rồi **Gửi bản thu đến Whisper**. Có thể bỏ chọn “Manual: nghe lại trước khi gửi Whisper” để tự nhận diện ngay sau khi dừng.
4. Tắt **Tự gửi transcript cho AI** nếu muốn sửa nội dung trước khi gửi. Transcript Whisper nguyên văn và nội dung thực tế gửi AI có nhãn riêng, không ghi đè lẫn nhau.
5. **Auto Conversation**: chọn chế độ Auto, nhấn Bắt đầu Auto. Nếu bật tự phát, AI đọc câu hỏi rồi tắt microphone trong khi đọc. Sau TTS, hệ thống đợi 350ms rồi mở mic, nghe tín hiệu, giữ pre-roll 400ms, yêu cầu ít nhất 400ms vượt ngưỡng và chờ im lặng 1.800ms để kết thúc. Khi đang nói lâu, kết thúc sau 25 giây (pre-roll có thể cộng thêm 400ms, vẫn dưới giới hạn decoder 30 giây).
6. Ngưỡng mặc định −42 dBFS, chỉnh được từ −65 đến −15. Giá trị âm nhỏ hơn nhạy hơn. Khi Auto đang LISTENING, có thể nhấn **Hiệu chuẩn nền**, giữ im lặng 1,5 giây; ngưỡng được đặt cao hơn mức nền đo được 10 dB và giới hạn trong khoảng cho phép. Khoảng im lặng chỉnh được 1.000–4.000ms để phù hợp lúc ngập ngừng.
7. **Tắt mic / dừng hội thoại** hoạt động cả khi đang xin quyền, thu âm, gửi STT, chờ AI hoặc phát giọng. Request đang chờ bị hủy, audio tracks/context/frame/worklet được dọn. Tab bị ẩn cũng tắt mic; bấm bắt đầu để tiếp tục. Lỗi TTS/autoplay sẽ dừng Auto và hiện cách thử lại, không tự thu trong khi loa còn đọc.

Nếu waveform không chuyển động, meter −∞ và bản thu nghe không có tiếng, hãy kiểm tra đúng thiết bị / nút mute / input level trong OS. Chưa có căn cứ để yêu cầu nói to hơn chỉ từ thông báo transcript rỗng. Waveform hiển thị tín hiệu thật phóng đại ×8 để dễ nhìn; RMS, peak và dBFS trong debug giữ số đo gốc. Không nối microphone ra loa.

### Debug bản thu và Whisper VAD

Bật **Bảng chẩn đoán audio** để xem constraints, deviceId yêu cầu và settings thực, track enabled/muted/readyState, sample rate/channel, MediaRecorder state, MIME/byte/duration, RMS/peak/dBFS, HTTP status/latency, codec/container sau decode và số ms được Whisper VAD giữ lại. Không có transcript, mật khẩu hoặc raw audio trong debug log của ứng dụng; panel chỉ hiển thị thông số trên tab.

- `SILENT_AUDIO`: decoder thấy toàn bộ samples bằng 0. Kiểm tra microphone và nghe lại.
- `NO_SPEECH_AFTER_VAD`: sau VAD không còn audio. Điều này chưa chứng minh bản thu ban đầu có tiếng nói.
- `EMPTY_TRANSCRIPT`: audio vẫn còn sau VAD nhưng Whisper không tạo chữ.

Sau khi **nghe lại và xác nhận có lời nói**, đánh dấu xác nhận rồi nhấn **Debug: thử lại đúng bản thu, không VAD**. Chỉ request thử lại đó gửi `debug=1&vad=off`; mặc định VAD vẫn bật. Cả Node và Python kiểm tra allowlist `de/en` và cờ debug. Whisper dùng task transcribe, không tự dịch. Không dùng nút này với audio im lặng/ồn vì STT có thể bịa chữ.

Audio preview dùng blob URL, được revoke khi thay bản thu/reset/đóng trang. Audio không được lưu xuống đĩa bởi ứng dụng. Khi không có voice đúng ngôn ngữ, UI thông báo thay vì dùng ngôn ngữ khác. Voice có nhãn local/online theo trình duyệt; voice online có thể xử lý văn bản bên ngoài. STT và LLM vẫn chạy local, không chấm phát âm từ transcript.

### Live transcription

Chưa bật live/partial transcript. Web Speech API có interimResults nhưng tùy browser có thể dùng dịch vụ cloud, không phù hợp ưu tiên local hiện tại. Whisper theo chunk đòi hỏi quản lý decoder/context/queue; mỗi MediaRecorder chunk không phải một file độc lập. Auto hiện dùng AudioWorklet PCM và tạo **một WAV mono 16 kHz hoàn chỉnh mỗi lượt**, resample bằng OfflineAudioContext khi device rate khác, rồi gọi STT và Qwen một lần. Đây là phát hiện lượt nói tự động, không phải streaming STT. RMS-based VAD chỉ phân loại mức tín hiệu; tiếng ồn lớn liên tục có thể vượt ngưỡng, cần hiệu chuẩn và kiểm thử môi trường thật.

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
.\.venv\Scripts\python.exe test/audio_pipeline.py
.\scripts\benchmark.ps1
```

- `npm test`: mock backend/Ollama/STT và DOM/MediaRecorder/SpeechSynthesis, kiểm tra validation, timeout, queue, auth, transcript, cleanup; không sử dụng mic thật.
- Python unit test: decoder audio thật, stats RMS/peak/duration, WAV hợp lệ, audio lỗi và vượt 30 giây; nạp model đã cache. `test/audio_pipeline.py` cần web/STT/Ollama đang chạy và hai fixture theo scripts/FIXTURE.md; kiểm tra Đức/Anh, WebM/Opus, MP4/AAC, silence/noise, debug VAD và STT → LLM. Codec test được chuyển mã trong RAM; không thu mic. Kết quả chỉ của mẫu public/synthetic nằm trong .runtime/audio-pipeline-results.json.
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

Tùy chọn thử nghiệm theo yêu cầu chủ máy: `ALLOW_WEAK_DEMO_PASSWORD=true` cho phép mật khẩu từ 6 ký tự và bỏ kiểm tra độ mạnh trong tunnel.ps1. Mặc định false. Lựa chọn này chỉ thay cấu hình xác thực demo, không tự đổi mật khẩu. `stop.ps1` dừng cả tunnel do project khởi động.

Tài liệu triển khai: [MediaRecorder stop/dataavailable](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop), [AudioWorkletNode](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode/AudioWorkletNode), [faster-whisper VAD](https://github.com/SYSTRAN/faster-whisper#vad-filter).
