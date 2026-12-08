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

## Kiểm tra mic trước (3 bước)

Mở [Test microphone local](http://localhost:31789/mic-test), hoặc thêm `/mic-test` vào **link ngrok hiện có**. Có thể mở từ Settings → Test microphone.

1. Nhấn **Cấp quyền / làm mới mic**.
2. Chọn **microphone cụ thể**, nhấn **Thu thử 5 giây** và nói một câu bình thường.
3. Nhấn **Nghe lại**. Player được đặt `muted=false`, `volume=1`; kiểm tra thực sự nghe thấy giọng của bạn.

Bài test chỉ dùng getUserMedia → MediaRecorder → Blob → audio player trong tab. Không có Whisper, Qwen, SpeechSynthesis hoặc VAD và không upload bản thu. Mặc định echo cancellation/noise suppression/auto gain **tắt riêng trong test**; có checkbox bật để so sánh hai lần thu. Màn hình hiện tên track thực, waveform/mức đầu vào, track settings, stream identity và số đo PCM của từng channel sau khi giải mã toàn bộ bản thu trong trình duyệt.

Meter và recorder độc lập: nếu AudioContext suspended hoặc meter lỗi, MediaRecorder vẫn thu trực tiếp từ MediaStream. Không giải phóng tracks cho đến sau dataavailable/onstop. Timer 5 giây không phụ thuộc meter. Bản thu có dung lượng vẫn có thể là PCM im lặng; chỉ đánh dấu có giọng khi chính người dùng nghe được. PCM khác 0 cũng có thể chỉ là nhiễu hoặc DC offset.

Nếu nghe im lặng: xem mic thực dùng, track enabled/muted/readyState, PCM RMS/peak/channel. Nếu PCM hoàn toàn 0, kiểm tra đúng input / mute / mức input thiết bị. Nếu PCM có tín hiệu nhưng loa im lặng, kiểm tra tab mute / loa / tai nghe / volume hệ điều hành. Thử so sánh xử lý âm thanh tắt/bật. Localhost và ngrok có quyền và device IDs riêng theo origin; không coi việc ID khác nhau giữa hai origin là lỗi capture.

## Nói chuyện với AI

Mở [Deutsch Talk local](http://localhost:31789), hoặc dùng link ngrok đang chạy. Chọn **Đức / Anh**, nhấn **microphone lớn** rồi nói. Đây là chế độ Auto mặc định: nghe ngay, đợi khoảng 1,8 giây im lặng, tự gửi một lượt đến Whisper rồi Qwen; AI hiện text và phát giọng, sau đó nghe tiếp. Không có nút gửi riêng cho mỗi lượt. Nhấn **Dừng** hoặc nút mic khi đang hoạt động để tắt hội thoại. Nút **Nhập text** dừng mic và mở ô nhập dự phòng dùng ngay khi cần.

Màn hình chính chỉ có chat, ngôn ngữ, trạng thái, waveform và các nút chính. Sửa ngữ pháp ngắn được đặt dưới câu AI khi model thực sự đề xuất thay đổi; câu không đổi không có một bubble nhận xét riêng. Transcript gốc vẫn được giữ trong chat; nếu chỉnh sửa/gửi lại bằng text thì đó là một bubble mới.

**Settings** chứa mic, cấp quyền, test 5 giây, trình độ, voice và hội thoại mới. Trong mục thu gọn **Thu âm thủ công / Debug** có Manual, preview, gửi Whisper thủ công, echo/noise/gain, ngưỡng VAD, silence timeout, hiệu chuẩn và metrics. Chọn Manual để thu/dừng và xem preview; luồng Auto vẫn tự gửi mặc dù tùy chọn autosend của Manual bị tắt.

Auto giữ 400ms pre-roll, yêu cầu ít nhất 400ms vượt ngưỡng, đợi im lặng 1.800ms (chỉnh 1.000–4.000), giới hạn nói 25s. Mic tắt trước STT/LLM/TTS, sau TTS đợi 350ms mới nghe tiếp. State/epoch chặn callback cũ sau khi dừng. RMS VAD là phép đo mức tín hiệu, không bảo đảm phân biệt được mọi tiếng ồn với lời nói. Tab bị ẩn tắt mic. Voice thiếu/autoplay lỗi có hướng xử lý trong trạng thái, không âm thầm dùng ngôn ngữ khác.

### Debug khi capture đã có giọng

Chỉ sau khi nghe được bản thu thật mới kiểm tra Whisper. Trong Settings/Debug có metadata của request STT và `SILENT_AUDIO`, `NO_SPEECH_AFTER_VAD`, `EMPTY_TRANSCRIPT`. Khi đã nghe và xác nhận audio có lời nói, có thể thử lại đúng bản thu với `debug=1&vad=off`; VAD mặc định không đổi. Ngôn ngữ en/de đi xuyên suốt frontend → STT → Qwen → TTS; Whisper transcribe không dịch.

Live transcription chưa triển khai. Không gọi Web Speech cloud, không gửi từng MediaRecorder chunk cho Whisper. Audio preview dùng blob URL được revoke khi thay bản thu/rời trang; audio không lưu xuống ổ đĩa. Giọng OS/browser có thể là voice online; STT và LLM vẫn local.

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

- `npm test`: mock backend/Ollama/STT và browser audio APIs; kiểm tra validation, timeout, queue, auth, ngôn ngữ, Auto, preview, test mic độc lập và cleanup. Không chứng nhận microphone vật lý.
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

Trang mic độc lập dùng [MediaRecorder.stream](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stream) để đối chiếu đúng MediaStream và [decodeAudioData](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData) để đo PCM trong RAM; volume/muted của player được đặt lại khi phát.
